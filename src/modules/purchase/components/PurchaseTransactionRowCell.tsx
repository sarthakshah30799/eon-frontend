import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFormContext, useWatch, type FieldPath } from 'react-hook-form';
import { toast } from 'react-hot-toast';
import { isCompleteValidPanNumber } from '@/modules/passengers/utils/passengerIdentityRules';
import {
  FormFieldAsyncSelect,
  FormFieldInput,
  FormFieldCheckbox,
} from '@/components/forms';
import {
  TradeModeEnum,
  TransactionPartyProfileTypeEnum,
  TransactionTypeEnum,
  TransactionTypeProfileEnum,
} from '@/modules/transactions';
import type {
  IPurchaseFormValues,
  IPurchasePricingData,
} from '../types/purchaseTypes';
import type { ITransactionReferenceSnapshot } from '@/modules/transactions';
import { productMatchesAvailability } from '@/modules/productProfile/utils';
import {
  PURCHASE_RATE_DECIMALS,
  calculateRoundedTransactionAmount,
  calculatePurchaseTransactionCommission,
  calculateTransactionRoundOff,
  calculateTransactionTotal,
  formatPurchaseDecimal,
  getPurchaseTransactionPricingSide,
  getPurchaseTransactionPricingSideLabel,
  isCardProductCode,
  isSurrenderBuyingProduct,
  isSurrenderBulkSaleProduct,
  isMultiCurrencyCardProduct,
  isTtProductCode,
  isTpProductCode,
  getTradableActiveCurrencyIds,
  PURCHASE_TRANSACTION_TEXT,
  resolveAgentCommissionRule,
  resolvePurchaseTransactionPreview,
  applyTtDealCoverPassengerAndParty,
} from '../utils/purchaseUtils';
import { EntityPickerField } from './EntityPickerField';
import type { AsyncSelectResponse } from '@/components/ui';
import type { IPartyProfileCommissionRule } from '@/modules/partyProfiles/types';
import {
  usePurchaseQuantityAvailability,
  useTpSettlementAvailability,
} from '../hooks';
import { TransactionItemRowShell } from '@/components/forms/TransactionItemsFieldArray/TransactionItemRowShell';
import { useAverageSellPrice } from '@/modules/transactions/hooks/useAverageSellPrice';
import { useCounterHoldCost } from '@/modules/transactions/hooks/useCounterHoldCost';
import { SelectPartyProfiles } from '@/modules/partyProfiles/components';
import {
  PartyProfileTypeEnum,
  type IPartyProfile,
} from '@/modules/partyProfiles/types';
import { SelectCardStockCards } from '@/modules/cardStock/components/SelectCardStockCards';
import type { CardStockSelectableCard } from '@/api/cardStock';
import { cardStockApi } from '@/api/cardStock';
import { DealCoverSelectModal } from './DealCoverSelectModal';
import type { IDealCoverRate } from '@/api/dealCoverRate';
import { useQuery } from '@tanstack/react-query';

interface PurchaseTransactionRowCellProps {
  rowIndex: number;
  fieldPrefix?: string;
  branchId?: string;
  counterId?: string;
  passengerId?: string;
  excludeTransactionId?: string;
  pricingData: IPurchasePricingData;
  agentCommissionRules?: IPartyProfileCommissionRule[];
  onOpenCurrencyPicker: (rowIndex: number, allowedCurrencyIds: string[]) => void;
  onRemove: (rowIndex: number) => void;
  canRemove: boolean;
  disabled?: boolean;
  rateEditable?: boolean;
  useAverageSellRate?: boolean;
  useCounterHoldCostRate?: boolean;
}

const loadProductOptions = async (
  inputValue: string,
  products: IPurchasePricingData['products']
): Promise<AsyncSelectResponse> => {
  const search = inputValue.trim().toLowerCase();

  return {
    options: products
      .filter(product => {
        if (!search) {
          return true;
        }

        return [product.productCode, product.productDescription]
          .join(' ')
          .toLowerCase()
          .includes(search);
      })
      .map(product => ({
        value: product.id,
        label: `${product.productCode} - ${product.productDescription}`,
      })),
  };
};

const rangeErrorType = 'buy-rate-range';

const formatRangeValue = (value?: string | null) => {
  if (value === undefined || value === null || value === '') {
    return '-';
  }

  const numericValue = Number(value);
  return Number.isFinite(numericValue)
    ? numericValue.toFixed(PURCHASE_RATE_DECIMALS)
    : value;
};

const normalizeValue = (value: unknown) => String(value ?? '').trim();

export const PurchaseTransactionRowCell = ({
  rowIndex,
  fieldPrefix = 'transactions',
  branchId = '',
  counterId = '',
  passengerId = '',
  excludeTransactionId,
  pricingData,
  agentCommissionRules = [],
  onOpenCurrencyPicker,
  onRemove,
  canRemove,
  disabled = false,
  rateEditable = true,
  useAverageSellRate = false,
  useCounterHoldCostRate = false,
}: PurchaseTransactionRowCellProps) => {
  const form = useFormContext<IPurchaseFormValues>();
  const [issuerPickerOpen, setIssuerPickerOpen] = useState(false);
  const [cardPickerOpen, setCardPickerOpen] = useState(false);
  const [ttDealPickerOpen, setTtDealPickerOpen] = useState(false);
  const fieldPath = useMemo(
    () => (fieldName: string) =>
      `${fieldPrefix}.${rowIndex}.${fieldName}` as FieldPath<IPurchaseFormValues>,
    [fieldPrefix, rowIndex]
  );
  const currencyId = useWatch({
    control: form.control,
    name: fieldPath('currencyId'),
  });
  const currencyCode = useWatch({
    control: form.control,
    name: fieldPath('currencyCode'),
  });
  const productId = useWatch({
    control: form.control,
    name: fieldPath('productId'),
  });
  const passengerPanNumber = useWatch({
    control: form.control,
    name: 'panNumber',
  });
  const transactionType = useWatch({
    control: form.control,
    name: 'transactionType',
  });
  const tradeMode = useWatch({
    control: form.control,
    name: 'tradeMode',
  });
  const purchasePageType = useWatch({
    control: form.control,
    name: 'purchasePageType',
  });
  const quantity = useWatch({
    control: form.control,
    name: fieldPath('quantity'),
  });
  const perValue = useWatch({
    control: form.control,
    name: fieldPath('per'),
  });
  const rateValue = useWatch({
    control: form.control,
    name: fieldPath('rate'),
  });
  const finalAmountValue = useWatch({
    control: form.control,
    name: fieldPath('finalAmount'),
  });
  const issuerPartyProfileId = useWatch({
    control: form.control,
    name: fieldPath('issuerPartyProfileId'),
  });
  const cardId = useWatch({ control: form.control, name: fieldPath('cardId') });
  const issuerSnapshot = useWatch({
    control: form.control,
    name: fieldPath('issuerPartyProfileSnapshot'),
  }) as ITransactionReferenceSnapshot | null;
  const cardSnapshot = useWatch({
    control: form.control,
    name: fieldPath('cardSnapshot'),
  }) as ITransactionReferenceSnapshot | null;
  const isReload = useWatch({
    control: form.control,
    name: fieldPath('isReload'),
  });
  const dealCoverId = useWatch({
    control: form.control,
    name: fieldPath('dealCoverId'),
  });
  const dealCoverSnapshot = useWatch({
    control: form.control,
    name: fieldPath('dealCoverSnapshot'),
  }) as ITransactionReferenceSnapshot | null;
  const allTransactions = useWatch({
    control: form.control,
    name: 'transactions',
  });
  const pricingRuleSnapshot = useWatch({
    control: form.control,
    name: fieldPath('pricingRuleSnapshot'),
  }) as Record<string, unknown> | null;
  const headerPartyProfileId = useWatch({
    control: form.control,
    name: 'partyProfileId',
  });
  const headerPartyProfileCode = useWatch({
    control: form.control,
    name: 'partyProfileCode',
  });
  const headerPartyProfileName = useWatch({
    control: form.control,
    name: 'partyProfileName',
  });
  const headerTransactionPartyProfileType = useWatch({
    control: form.control,
    name: 'transactionPartyProfileType',
  });

  const selectedProduct = useMemo(
    () =>
      (pricingData.products ?? []).find(
        product => product.id === String(productId || '')
      ) ?? null,
    [pricingData.products, productId]
  );
  const isCardProduct = isCardProductCode(selectedProduct?.productCode);
  const isTtProduct = isTtProductCode(selectedProduct?.productCode);
  const isTpProduct = isTpProductCode(selectedProduct?.productCode);
  const hasLinkedIssuers =
    (selectedProduct?.issuerProfileIds?.length ?? 0) > 0;
  const isEmPurchase = isSurrenderBuyingProduct({
    productCode: selectedProduct?.productCode,
    maintainBlankStockOfProduct: selectedProduct?.maintainBlankStockOfProduct,
    availableInRetailBuying: selectedProduct?.availableInRetailBuying,
    availableInBulkSelling: selectedProduct?.availableInBulkSelling,
    issuerProfileIds: selectedProduct?.issuerProfileIds,
  }) && transactionType === TransactionTypeEnum.PURCHASE;
  const isTpPurchase =
    isTpProduct && transactionType === TransactionTypeEnum.PURCHASE;
  const isEmBulkSale =
    isSurrenderBulkSaleProduct({
      productCode: selectedProduct?.productCode,
      maintainBlankStockOfProduct: selectedProduct?.maintainBlankStockOfProduct,
      availableInRetailBuying: selectedProduct?.availableInRetailBuying,
      availableInBulkSelling: selectedProduct?.availableInBulkSelling,
      issuerProfileIds: selectedProduct?.issuerProfileIds,
    }) && transactionType === TransactionTypeEnum.SALE;
  const showIssuerField =
    isTpProduct ||
    (hasLinkedIssuers &&
      (isCardProduct || isTtProduct || isEmPurchase || isEmBulkSale));
  const showCardField =
    !isTpProduct &&
    hasLinkedIssuers &&
    (isCardProduct || isEmPurchase || isEmBulkSale);
  const isMultiCurrencyCard = isMultiCurrencyCardProduct(
    selectedProduct?.productCode
  );
  const isSaleCardProduct =
    isCardProduct && transactionType === TransactionTypeEnum.SALE;
  const isTtDealLocked = Boolean(dealCoverId);
  const isTpSale = isTpProduct && transactionType === TransactionTypeEnum.SALE;
  /** TT punches against a deal cover, not branch currency stock (same exclusion as CARD). TP sale validates against HO settlement inventory. */
  const skipsCurrencyStockCheck =
    isSaleCardProduct ||
    isTtProduct ||
    isTtDealLocked ||
    isEmPurchase ||
    isEmBulkSale ||
    isTpProduct;

  const baseSaleRateQuery = useQuery({
    queryKey: ['card-stock', 'base-sale-rate', currencyId],
    queryFn: () => cardStockApi.getBaseSaleRate(String(currencyId)),
    enabled: isEmPurchase && Boolean(currencyId),
  });
  const baseSaleRate = Number(baseSaleRateQuery.data?.baseSaleRate ?? 0);

  useEffect(() => {
    if (!isEmPurchase || !currencyId) return;
    const rateNum = Number(rateValue);
    const rateField = fieldPath('rate');
    if (baseSaleRate > 0 && Number.isFinite(rateNum) && rateNum > baseSaleRate) {
      form.setError(rateField, {
        type: 'base-sale-rate',
        message: 'Rate cannot exceed base sale price',
      });
    } else if (form.getFieldState(rateField).error?.type === 'base-sale-rate') {
      form.clearErrors(rateField);
    }
  }, [baseSaleRate, currencyId, fieldPath, form, isEmPurchase, rateValue]);

  const selectedProductCurrencyRule = useMemo(
    () =>
      (pricingData.productCurrencyRates ?? []).find(
        rule =>
          rule.currencyId === String(currencyId || '') &&
          rule.productId === String(productId || '')
      ) ?? null,
    [currencyId, pricingData.productCurrencyRates, productId]
  );
  const pricingSide = getPurchaseTransactionPricingSide(transactionType);
  const averageSellRateQuery = useAverageSellPrice({
    productId: String(productId || ''),
    currencyId: String(currencyId || ''),
    enabled: useAverageSellRate,
  });
  const counterHoldCostQuery = useCounterHoldCost({
    branchId,
    counterId,
    currencyId: String(currencyId || ''),
    enabled: useCounterHoldCostRate,
  });
  const pricingSideLabel =
    getPurchaseTransactionPricingSideLabel(transactionType);

  const preview = useMemo(
    () =>
      resolvePurchaseTransactionPreview(
        pricingData,
        String(currencyId || ''),
        String(productId || '')
      ),
    [currencyId, pricingData, productId]
  );

  const effectiveGroupCode = preview?.effectiveGroupCode ?? '';
  const selectedSidePreview =
    pricingSide === 'sale' ? (preview?.sale ?? null) : (preview?.buy ?? null);
  const selectedCurrencyProfile = useMemo(
    () =>
      (pricingData.currencies ?? []).find(
        currency => currency.id === String(currencyId || '')
      ) ?? null,
    [currencyId, pricingData.currencies]
  );
  const calculatedRate = useCounterHoldCostRate
    ? counterHoldCostQuery.data?.holdCostRate &&
      selectedCurrencyProfile?.ratePer
      ? (
          Number(counterHoldCostQuery.data.holdCostRate) *
          Number(selectedCurrencyProfile.ratePer)
        ).toFixed(PURCHASE_RATE_DECIMALS)
      : ''
    : useAverageSellRate
      ? averageSellRateQuery.data?.averageSellRate ||
        selectedSidePreview?.appliedFinalRate ||
        ''
      : (selectedSidePreview?.appliedFinalRate ?? '');
  const quantityAvailabilityQuery = usePurchaseQuantityAvailability({
    branchId,
    counterId,
    currencyId: String(currencyId || ''),
    productId: String(productId || ''),
    excludeTransactionId,
    enabled: Boolean(
      branchId &&
        counterId &&
        currencyId &&
        productId &&
        !skipsCurrencyStockCheck
    ),
    queryKeyPrefix: 'transaction-quantity-availability',
  });
  const quantityAvailability = quantityAvailabilityQuery.data ?? null;

  const effectiveTpIssuerId = String(issuerPartyProfileId || '').trim();
  const tpAvailabilityQuery = useTpSettlementAvailability({
    currencyId: String(currencyId || ''),
    issuerPartyProfileId: effectiveTpIssuerId || undefined,
    hoBranchId: String(branchId || ''),
    enabled: isTpSale && Boolean(currencyId),
  });
  const tpAvailability = tpAvailabilityQuery.data ?? null;
  const agentCommissionRule = useMemo(
    () =>
      resolveAgentCommissionRule(
        agentCommissionRules,
        String(selectedCurrencyProfile?.currencyCode || ''),
        String(selectedProduct?.productCode || '')
      ),
    [
      agentCommissionRules,
      selectedProduct?.productCode,
      selectedCurrencyProfile?.currencyCode,
    ]
  );
  const total = useMemo(
    () =>
      calculateTransactionTotal(
        String(quantity || ''),
        String(rateValue || ''),
        selectedCurrencyProfile?.ratePer || 1
      ),
    [quantity, rateValue, selectedCurrencyProfile?.ratePer]
  );
  const roundedTotal = useMemo(
    () => calculateRoundedTransactionAmount(total),
    [total]
  );
  const roundOffAmount = useMemo(
    () => calculateTransactionRoundOff(total),
    [total]
  );
  const commissionAmount = useMemo(
    () =>
      calculatePurchaseTransactionCommission(
        String(finalAmountValue || roundedTotal || total || ''),
        String(quantity || ''),
        selectedCurrencyProfile?.ratePer || 1,
        agentCommissionRule
      ),
    [
      agentCommissionRule,
      finalAmountValue,
      roundedTotal,
      selectedCurrencyProfile?.ratePer,
      quantity,
      total,
    ]
  );
  const commissionSnapshot = useMemo(
    () =>
      agentCommissionRule
        ? {
            currencyCode: selectedCurrencyProfile?.currencyCode || '',
            productCode: selectedProduct?.productCode || '',
            commissionType: agentCommissionRule.commissionType,
            commissionValue: agentCommissionRule.commissionValue,
            ratePer: selectedCurrencyProfile?.ratePer || '1',
          }
        : null,
    [
      agentCommissionRule,
      selectedCurrencyProfile?.currencyCode,
      selectedCurrencyProfile?.ratePer,
      selectedProduct?.productCode,
    ]
  );
  const hasCurrencyProductSelection = Boolean(currencyId && productId);
  const tpAvailabilityHelpText = useMemo(() => {
    if (!isTpSale || !hasCurrencyProductSelection) return '';
    if (tpAvailabilityQuery.isLoading) return 'Checking accepted TP...';
    const availNum = Number(tpAvailability?.availableQuantity ?? 0);
    if (availNum > 0) {
      return `Avail: ${formatPurchaseDecimal(tpAvailability?.availableQuantity, PURCHASE_RATE_DECIMALS)}`;
    }
    return 'No accepted TP cheques';
  }, [
    hasCurrencyProductSelection,
    isTpSale,
    tpAvailability?.availableQuantity,
    tpAvailabilityQuery.isLoading,
  ]);
  const holdCostRateValue = Number(
    counterHoldCostQuery.data?.holdCostRate ?? 0
  );
  const hasHoldCostRate =
    Number.isFinite(holdCostRateValue) && holdCostRateValue > 0;
  const rateHelperText = !hasCurrencyProductSelection
    ? ''
    : useCounterHoldCostRate
      ? counterHoldCostQuery.isLoading || counterHoldCostQuery.isFetching
        ? 'Loading source counter hold cost...'
        : hasHoldCostRate
          ? 'Using source counter hold cost'
          : 'No closing stock balance for this source branch/counter/currency'
      : preview?.effectiveSource === 'product-override'
        ? 'Using product-currency override'
        : preview?.effectiveSource === 'group-default'
          ? `Using group default${effectiveGroupCode ? ` (${effectiveGroupCode})` : ''}`
          : 'No matching rate found';
  const selectedSideCurrencyRule =
    selectedProductCurrencyRule?.[pricingSide] ?? null;
  const sideMinRate = selectedSideCurrencyRule?.minRate ?? '';
  const sideMaxRate = selectedSideCurrencyRule?.maxRate ?? '';
  const hasSideRange = Boolean(sideMinRate || sideMaxRate);
  const availabilityErrorType = 'available-quantity-exceeded';
  const tpAvailabilityErrorType = 'tp-available-quantity-exceeded';
  const lastAutoFilledRateRef = useRef({
    selectionKey: '',
    value: '',
  });
  const hasManualRateChangeRef = useRef(false);
  const selectionKey = `${currencyId || ''}:${productId || ''}`;
  const cardSelectionContextKey = isMultiCurrencyCard
    ? `${branchId}:${passengerId}:${productId || ''}:${issuerPartyProfileId || ''}`
    : `${branchId}:${passengerId}:${currencyId || ''}:${productId || ''}:${issuerPartyProfileId || ''}`;
  const previousCardSelectionContextRef = useRef(cardSelectionContextKey);

  useEffect(() => {
    if (previousCardSelectionContextRef.current === cardSelectionContextKey)
      return;
    previousCardSelectionContextRef.current = cardSelectionContextKey;
    if (!cardId) return;
    form.setValue(fieldPath('cardId'), '', {
      shouldDirty: true,
      shouldValidate: true,
    });
    form.setValue(fieldPath('cardSnapshot'), null, { shouldDirty: true });
  }, [cardId, cardSelectionContextKey, fieldPath, form]);

  useEffect(() => {
    if (disabled || !preview || !currencyId || !productId) return;
    if (
      pricingRuleSnapshot?.currencyId === currencyId &&
      pricingRuleSnapshot?.productId === productId
    )
      return;
    form.setValue(
      fieldPath('pricingRuleSnapshot'),
      { ...preview, currencyId, productId },
      {
        shouldDirty: false,
        shouldTouch: false,
        shouldValidate: false,
      }
    );
  }, [
    currencyId,
    disabled,
    fieldPath,
    form,
    pricingRuleSnapshot,
    preview,
    productId,
  ]);

  useEffect(() => {
    hasManualRateChangeRef.current = false;
  }, [selectionKey]);

  useEffect(() => {
    const fieldName = fieldPath('rate');
    const currentRate = String(rateValue ?? '').trim();

    if (!hasCurrencyProductSelection || !calculatedRate) {
      return;
    }

    if (!currentRate && hasManualRateChangeRef.current) {
      return;
    }

    const shouldResetToCalculatedRate =
      lastAutoFilledRateRef.current.selectionKey !== selectionKey ||
      !currentRate ||
      currentRate === lastAutoFilledRateRef.current.value;

    if (!shouldResetToCalculatedRate || currentRate === calculatedRate) {
      return;
    }

    form.setValue(fieldName, calculatedRate, {
      shouldDirty: false,
      shouldTouch: false,
      shouldValidate: false,
    });
    lastAutoFilledRateRef.current = {
      selectionKey,
      value: calculatedRate,
    };
  }, [
    calculatedRate,
    form,
    hasCurrencyProductSelection,
    fieldPath,
    rowIndex,
    rateValue,
    selectionKey,
  ]);

  useEffect(() => {
    const fieldName = fieldPath('per');
    const nextPer = String(selectedCurrencyProfile?.ratePer ?? '').trim();
    const currentPer = normalizeValue(perValue);

    if (currentPer !== nextPer) {
      form.setValue(fieldName, nextPer, {
        shouldDirty: false,
        shouldTouch: false,
        shouldValidate: false,
      });
    }
  }, [fieldPath, form, perValue, rowIndex, selectedCurrencyProfile?.ratePer]);

  useEffect(() => {
    const nextProductCode = selectedProduct?.productCode ?? '';
    const nextProductDescription = selectedProduct?.productDescription ?? '';
    const nextMaintainBlankStock =
      selectedProduct?.maintainBlankStockOfProduct !== false;
    const nextHasIssuerLinks =
      isTpProduct || (selectedProduct?.issuerProfileIds?.length ?? 0) > 0;
    const currentProductCode = normalizeValue(
      form.getValues(fieldPath('productCode'))
    );
    const currentProductDescription = normalizeValue(
      form.getValues(fieldPath('productDescription'))
    );
    const currentMaintainBlankStock = Boolean(
      form.getValues(fieldPath('maintainBlankStockOfProduct'))
    );
    const currentHasIssuerLinks = Boolean(
      form.getValues(fieldPath('hasIssuerLinks'))
    );

    if (currentProductCode !== nextProductCode) {
      form.setValue(fieldPath('productCode'), nextProductCode, {
        shouldDirty: false,
        shouldTouch: false,
        shouldValidate: false,
      });
    }

    if (currentProductDescription !== nextProductDescription) {
      form.setValue(fieldPath('productDescription'), nextProductDescription, {
        shouldDirty: false,
        shouldTouch: false,
        shouldValidate: false,
      });
    }

    if (currentMaintainBlankStock !== nextMaintainBlankStock) {
      form.setValue(
        fieldPath('maintainBlankStockOfProduct'),
        nextMaintainBlankStock,
        {
          shouldDirty: false,
          shouldTouch: false,
          shouldValidate: false,
        }
      );
    }

    if (currentHasIssuerLinks !== nextHasIssuerLinks) {
      form.setValue(fieldPath('hasIssuerLinks'), nextHasIssuerLinks, {
        shouldDirty: false,
        shouldTouch: false,
        shouldValidate: false,
      });
    }

    if (!nextHasIssuerLinks) {
      const currentIssuerId = normalizeValue(
        form.getValues(fieldPath('issuerPartyProfileId'))
      );
      const currentCardId = normalizeValue(
        form.getValues(fieldPath('cardId'))
      );
      if (currentIssuerId) {
        form.setValue(fieldPath('issuerPartyProfileId'), '', {
          shouldDirty: true,
          shouldValidate: true,
        });
        form.setValue(fieldPath('issuerPartyProfileSnapshot'), null, {
          shouldDirty: true,
        });
      }
      if (currentCardId) {
        form.setValue(fieldPath('cardId'), '', {
          shouldDirty: true,
          shouldValidate: true,
        });
        form.setValue(fieldPath('cardSnapshot'), null, { shouldDirty: true });
        form.setValue(fieldPath('isReload'), false, {
          shouldDirty: true,
          shouldValidate: false,
        });
      }
    }
  }, [fieldPath, form, isTpProduct, selectedProduct]);

  useEffect(() => {
    const isIssuerOrMiscSale =
      purchasePageType === TransactionTypeProfileEnum.SALE_MISC ||
      headerTransactionPartyProfileType ===
        TransactionPartyProfileTypeEnum.MISC;

    if (
      transactionType === TransactionTypeEnum.SALE &&
      isIssuerOrMiscSale &&
      headerPartyProfileId &&
      (isCardProduct || isEmBulkSale)
    ) {
      const currentIssuerId = normalizeValue(
        form.getValues(fieldPath('issuerPartyProfileId'))
      );
      if (!currentIssuerId) {
        form.setValue(fieldPath('issuerPartyProfileId'), headerPartyProfileId, {
          shouldDirty: false,
          shouldValidate: true,
        });
        form.setValue(
          fieldPath('issuerPartyProfileSnapshot'),
          {
            id: headerPartyProfileId,
            code: headerPartyProfileCode || '',
            name: headerPartyProfileName || '',
          },
          { shouldDirty: false }
        );
      }
    }
  }, [
    fieldPath,
    form,
    headerPartyProfileCode,
    headerPartyProfileId,
    headerPartyProfileName,
    headerTransactionPartyProfileType,
    isCardProduct,
    isEmBulkSale,
    isTpProduct,
    purchasePageType,
    transactionType,
  ]);

  useEffect(() => {
    const fieldName = fieldPath('rate');
    if (!hasCurrencyProductSelection) {
      if (form.getFieldState(fieldName).error?.type === rangeErrorType) {
        form.clearErrors(fieldName);
      }
      return;
    }

    const currentRate = String(rateValue ?? '').trim();

    if (!currentRate) {
      if (form.getFieldState(fieldName).error?.type === rangeErrorType) {
        form.clearErrors(fieldName);
      }
      return;
    }

    const parsedRate = Number(currentRate);
    const parsedMinRate = sideMinRate ? Number(sideMinRate) : null;
    const parsedMaxRate = sideMaxRate ? Number(sideMaxRate) : null;

    if (!Number.isFinite(parsedRate)) {
      form.setError(fieldName, {
        type: rangeErrorType,
        message: 'Enter a valid rate',
      });
      return;
    }

    if (
      parsedMinRate !== null &&
      Number.isFinite(parsedMinRate) &&
      parsedRate < parsedMinRate
    ) {
      form.setError(fieldName, {
        type: rangeErrorType,
        message: `${pricingSideLabel} rate cannot be lower than ${formatRangeValue(sideMinRate)}`,
      });
      return;
    }

    if (
      parsedMaxRate !== null &&
      Number.isFinite(parsedMaxRate) &&
      parsedRate > parsedMaxRate
    ) {
      form.setError(fieldName, {
        type: rangeErrorType,
        message: `${pricingSideLabel} rate cannot be higher than ${formatRangeValue(sideMaxRate)}`,
      });
      return;
    }

    if (form.getFieldState(fieldName).error?.type === rangeErrorType) {
      form.clearErrors(fieldName);
    }
  }, [
    form,
    hasCurrencyProductSelection,
    pricingSideLabel,
    fieldPath,
    rowIndex,
    rateValue,
    sideMaxRate,
    sideMinRate,
  ]);

  useEffect(() => {
    const fieldName = fieldPath('quantity');
    const currentQuantity = Number(String(quantity ?? '').trim() || 0);
    const availableQuantity = Number(
      String(quantityAvailability?.availableQuantity ?? '').trim() || 0
    );
    const quantityFieldState = form.getFieldState(fieldName);

    const isTransferMode = Boolean(useCounterHoldCostRate);
    const rawFormValues = form.getValues() as unknown as Record<string, unknown>;
    const isFakeCurrencyMode =
      form.getValues('purchasePageType') === 'FAKE_CURRENCY' ||
      rawFormValues?.['slug'] === 'FAKE_CURRENCY';
    const shouldValidateCounterStock =
      (transactionType === TransactionTypeEnum.SALE ||
        isTransferMode ||
        isFakeCurrencyMode) &&
      !skipsCurrencyStockCheck;

    if (!hasCurrencyProductSelection || !shouldValidateCounterStock) {
      if (quantityFieldState.error?.type === availabilityErrorType) {
        form.clearErrors(fieldName);
      }
      return;
    }

    if (!Number.isFinite(currentQuantity) || currentQuantity <= 0) {
      if (quantityFieldState.error?.type === availabilityErrorType) {
        form.clearErrors(fieldName);
      }
      return;
    }

    if (
      Number.isFinite(availableQuantity) &&
      currentQuantity > availableQuantity
    ) {
      form.setError(fieldName, {
        type: availabilityErrorType,
        message: `Quantity cannot exceed available stock of ${formatPurchaseDecimal(availableQuantity, PURCHASE_RATE_DECIMALS)}`,
      });
      return;
    }

    if (quantityFieldState.error?.type === availabilityErrorType) {
      form.clearErrors(fieldName);
    }
  }, [
    form,
    hasCurrencyProductSelection,
    fieldPath,
    skipsCurrencyStockCheck,
    quantity,
    quantityAvailability?.availableQuantity,
    rowIndex,
    transactionType,
    useCounterHoldCostRate,
  ]);

  useEffect(() => {
    const fieldName = fieldPath('quantity');
    const currentQuantity = Number(String(quantity ?? '').trim() || 0);
    const availableTp = Number(
      String(tpAvailability?.availableQuantity ?? '').trim() || 0
    );
    const quantityFieldState = form.getFieldState(fieldName);

    if (!isTpSale || !hasCurrencyProductSelection) {
      if (quantityFieldState.error?.type === tpAvailabilityErrorType) {
        form.clearErrors(fieldName);
      }
      return;
    }

    if (!Number.isFinite(currentQuantity) || currentQuantity <= 0) {
      if (quantityFieldState.error?.type === tpAvailabilityErrorType) {
        form.clearErrors(fieldName);
      }
      return;
    }

    if (currentQuantity > availableTp) {
      form.setError(fieldName, {
        type: tpAvailabilityErrorType,
        message: `Available accepted cheques exceeded (Available: ${formatPurchaseDecimal(availableTp, PURCHASE_RATE_DECIMALS)})`,
      });
      return;
    }

    if (quantityFieldState.error?.type === tpAvailabilityErrorType) {
      form.clearErrors(fieldName);
    }
  }, [
    fieldPath,
    form,
    hasCurrencyProductSelection,
    isTpSale,
    quantity,
    tpAvailability?.availableQuantity,
  ]);

  useEffect(() => {
    const fieldName = fieldPath('total');
    const currentTotal = normalizeValue(form.getValues(fieldName));

    if (currentTotal !== total) {
      form.setValue(fieldName, total, {
        shouldDirty: false,
        shouldTouch: false,
        shouldValidate: false,
      });
    }
  }, [fieldPath, form, rowIndex, total]);

  useEffect(() => {
    const roundOffField = fieldPath('roundOff');
    const finalAmountField = fieldPath('finalAmount');
    const currentRoundOff = normalizeValue(form.getValues(roundOffField));
    const currentFinalAmount = normalizeValue(form.getValues(finalAmountField));

    if (currentRoundOff !== roundOffAmount) {
      form.setValue(roundOffField, roundOffAmount, {
        shouldDirty: false,
        shouldTouch: false,
        shouldValidate: false,
      });
    }

    if (currentFinalAmount !== roundedTotal) {
      form.setValue(finalAmountField, roundedTotal, {
        shouldDirty: false,
        shouldTouch: false,
        shouldValidate: false,
      });
    }
  }, [fieldPath, form, rowIndex, roundedTotal, roundOffAmount]);

  useEffect(() => {
    const fieldName = fieldPath('commission');
    const currentCommission = normalizeValue(form.getValues(fieldName));
    const nextCommission = commissionAmount || '';

    if (currentCommission !== nextCommission) {
      form.setValue(fieldName, nextCommission, {
        shouldDirty: false,
        shouldTouch: false,
        shouldValidate: false,
      });
    }
  }, [commissionAmount, fieldPath, form, rowIndex]);

  useEffect(() => {
    const fieldName = fieldPath('commissionSnapshot');
    const currentSnapshot = form.getValues(fieldName);
    const nextSnapshot = commissionSnapshot;
    if (JSON.stringify(currentSnapshot) !== JSON.stringify(nextSnapshot)) {
      form.setValue(fieldName, nextSnapshot, {
        shouldDirty: false,
        shouldTouch: false,
        shouldValidate: false,
      });
    }
  }, [commissionSnapshot, fieldPath, form, rowIndex]);

  const productLoadOptions = useCallback(
    (inputValue: string) =>
      loadProductOptions(
        inputValue,
        (pricingData.products ?? []).filter(product =>
          productMatchesAvailability(product, {
            kind: 'sale_purchase',
            transactionType:
              transactionType ?? TransactionTypeEnum.PURCHASE,
            tradeMode: tradeMode ?? TradeModeEnum.BULK,
          })
        )
      ),
    [pricingData.products, tradeMode, transactionType]
  );
  const allowedCurrencyIds = useMemo(
    () => getTradableActiveCurrencyIds(pricingData.currencies ?? []),
    [pricingData.currencies]
  );
  const clearProductDependentFields = useCallback(() => {
    form.setValue(fieldPath('currencyId'), '', {
      shouldDirty: true,
      shouldValidate: true,
    });
    form.setValue(fieldPath('currencyCode'), '', {
      shouldDirty: true,
      shouldValidate: false,
    });
    form.setValue(fieldPath('currencyName'), '', {
      shouldDirty: true,
      shouldValidate: false,
    });
    form.setValue(fieldPath('per'), '', {
      shouldDirty: false,
      shouldTouch: false,
      shouldValidate: false,
    });
    form.setValue(fieldPath('issuerPartyProfileId'), '', {
      shouldDirty: true,
      shouldValidate: true,
    });
    form.setValue(fieldPath('issuerPartyProfileSnapshot'), null, {
      shouldDirty: true,
    });
    form.setValue(fieldPath('cardId'), '', {
      shouldDirty: true,
      shouldValidate: true,
    });
    form.setValue(fieldPath('cardSnapshot'), null, { shouldDirty: true });
    form.setValue(fieldPath('quantity'), '', {
      shouldDirty: true,
      shouldValidate: true,
    });
    form.setValue(fieldPath('isReload'), false, {
      shouldDirty: true,
      shouldValidate: false,
    });
    form.setValue(fieldPath('dealCoverId'), '', {
      shouldDirty: true,
      shouldValidate: true,
    });
    form.setValue(fieldPath('dealCoverSnapshot'), null, {
      shouldDirty: true,
    });
    form.setValue(fieldPath('rate'), '', {
      shouldDirty: true,
      shouldValidate: true,
    });
    form.setValue(fieldPath('total'), '', {
      shouldDirty: false,
      shouldTouch: false,
      shouldValidate: false,
    });
    form.setValue(fieldPath('roundOff'), '', {
      shouldDirty: false,
      shouldTouch: false,
      shouldValidate: false,
    });
    form.setValue(fieldPath('finalAmount'), '', {
      shouldDirty: false,
      shouldTouch: false,
      shouldValidate: false,
    });
    form.setValue(fieldPath('commission'), '', {
      shouldDirty: false,
      shouldTouch: false,
      shouldValidate: false,
    });
    form.setValue(fieldPath('commissionSnapshot'), null, {
      shouldDirty: false,
      shouldTouch: false,
      shouldValidate: false,
    });
    form.setValue(fieldPath('pricingRuleSnapshot'), null, {
      shouldDirty: false,
      shouldTouch: false,
      shouldValidate: false,
    });
    setCardPickerOpen(false);
    setIssuerPickerOpen(false);
    setTtDealPickerOpen(false);
  }, [fieldPath, form]);

  return (
    <TransactionItemRowShell
      title={`Transaction Item ${rowIndex + 1}`}
      availabilityText={
        isTpSale && hasCurrencyProductSelection ? (
          tpAvailabilityQuery.isLoading ? (
            'Checking accepted TP...'
          ) : Number(tpAvailability?.availableQuantity ?? 0) > 0 ? (
            <>
              <b>Available accepted TP{effectiveTpIssuerId ? '' : ' (all issuers)'}:</b>{' '}
              {formatPurchaseDecimal(
                tpAvailability?.availableQuantity,
                PURCHASE_RATE_DECIMALS
              )}{' '}
              ({tpAvailability?.itemCount ?? 0}{' '}
              {tpAvailability?.itemCount === 1 ? 'item' : 'items'})
              {!effectiveTpIssuerId ? ' — Select issuer to allocate' : ''}
            </>
          ) : (
            effectiveTpIssuerId
              ? 'No accepted TP cheques for selected issuer awaiting settlement'
              : 'No accepted TP cheques awaiting settlement in this branch'
          )
        ) : hasCurrencyProductSelection && !skipsCurrencyStockCheck ? (
          quantityAvailabilityQuery.isLoading ? (
            'Checking available quantity...'
          ) : (
            <>
              <b>Available:</b>{' '}
              {formatPurchaseDecimal(
                quantityAvailability?.availableQuantity,
                PURCHASE_RATE_DECIMALS
              )}{' '}
              <b>Purchased:</b>{' '}
              {formatPurchaseDecimal(
                quantityAvailability?.purchasedQuantity,
                PURCHASE_RATE_DECIMALS
              )}{' '}
              <b>Sold:</b>{' '}
              {formatPurchaseDecimal(
                quantityAvailability?.soldQuantity,
                PURCHASE_RATE_DECIMALS
              )}
              {Number(quantityAvailability?.heldTransferQuantity ?? 0) > 0 ? (
                <>
                  {' '}
                  <b>Held:</b>{' '}
                  {formatPurchaseDecimal(
                    quantityAvailability?.heldTransferQuantity,
                    PURCHASE_RATE_DECIMALS
                  )}
                </>
              ) : null}
            </>
          )
        ) : null
      }
      canRemove={canRemove}
      disabled={disabled}
      onRemove={() => onRemove(rowIndex)}
    >
      <div className="flex flex-wrap gap-2 px-1 py-1 lg:flex-nowrap">
        <div
          className={`min-w-0 basis-[46%] sm:basis-[31%] md:basis-[22%] lg:basis-0 lg:flex-1 ${productId ? 'lg:max-w-[130px]' : 'lg:max-w-[200px]'}`}
        >
          <FormFieldAsyncSelect
            name={fieldPath('productId')}
            label="Product"
            loadOptions={productLoadOptions}
            placeholder="Select product"
            disabled={disabled || isTtDealLocked}
            size="sm"
            isSearchable
            className="w-full"
            displayValue="code"
            onValueChange={() => {
              clearProductDependentFields();
            }}
          />
        </div>
        <div
          data-field-name={fieldPath('currencyId')}
          className={`min-w-0 basis-[46%] sm:basis-[31%] md:basis-[18%] lg:basis-0 lg:flex-1 ${currencyCode ? 'lg:max-w-[60px]' : ''}`}
        >
          <EntityPickerField
            label="Currency"
            value={currencyCode ? `${currencyCode}` : ''}
            placeholder="Select currency"
            onClick={() => {
              if (!productId || isTtDealLocked) {
                return;
              }

              onOpenCurrencyPicker(rowIndex, allowedCurrencyIds);
            }}
            disabled={disabled || !productId || isTtDealLocked}
            helperText={
              !productId
                ? PURCHASE_TRANSACTION_TEXT.selectProductFirst
                : rateHelperText || undefined
            }
            buttonPosition="bottom"
          />
          {typeof (
            form.formState.errors.transactions?.[rowIndex] as
              | { currencyId?: { message?: string } }
              | undefined
          )?.currencyId?.message === 'string' ? (
            <p role="alert" className="mt-1 text-sm text-error-600">
              {
                (
                  form.formState.errors.transactions?.[rowIndex] as {
                    currencyId?: { message?: string };
                  }
                ).currencyId?.message
              }
            </p>
          ) : null}
        </div>
        {showIssuerField ? (
          <div className="min-w-0 basis-[46%] sm:basis-[31%] md:basis-[18%] lg:basis-0 lg:flex-1">
            <EntityPickerField
              label="Issuer"
              value={String(issuerSnapshot?.name ?? issuerSnapshot?.code ?? '')}
              placeholder="Select issuer"
              disabled={disabled || !productId || isTtDealLocked}
              helperText={
                !productId
                  ? PURCHASE_TRANSACTION_TEXT.selectProductFirst
                  : undefined
              }
              onClick={() => {
                if (!isTtDealLocked) setIssuerPickerOpen(true);
              }}
              buttonPosition="bottom"
            />
          </div>
        ) : null}
        {isEmBulkSale && showCardField ? (
          <div className="min-w-0 basis-full sm:basis-[48%] md:basis-[22%] lg:basis-0 lg:flex-1 lg:min-w-0 lg:max-w-[120px] xl:max-w-[145px] min-[1464px]:max-w-[170px]">
            <EntityPickerField
              label="EM unit"
              value={String(
                cardSnapshot?.maskedCardNumber ?? cardSnapshot?.series ?? ''
              )}
              placeholder="Select EM unit"
              disabled={disabled || !issuerPartyProfileId}
              onClick={() => setCardPickerOpen(true)}
              buttonPosition="bottom"
            />
          </div>
        ) : null}
        <div className="relative min-w-0 basis-[46%] sm:basis-[31%] md:basis-[18%] lg:basis-auto lg:flex-none lg:w-[82px] lg:min-w-[82px] lg:max-w-[82px]">
          <FormFieldInput
            name={fieldPath('quantity')}
            label={
              isSaleCardProduct ||
              isTtProduct ||
              isEmPurchase ||
              isEmBulkSale ||
              isTpProduct
                ? PURCHASE_TRANSACTION_TEXT.feAmountLabel
                : isCardProduct
                  ? PURCHASE_TRANSACTION_TEXT.denominationLabel
                  : PURCHASE_TRANSACTION_TEXT.quantityLabel
            }
            type="number"
            inputMode="decimal"
            step={`0.${'0'.repeat(PURCHASE_RATE_DECIMALS - 1)}1`}
            maxDecimalPlaces={PURCHASE_RATE_DECIMALS}
            valueTransform="none"
            disabled={disabled || isTtDealLocked || isEmBulkSale}
            readOnly={isEmBulkSale}
            classes={{ container: 'w-full' }}
          />
          {tpAvailabilityHelpText ? (
            <div
              className="mt-1 text-[11px] text-text-tertiary truncate"
              title={tpAvailabilityHelpText}
            >
              {tpAvailabilityHelpText}
            </div>
          ) : null}
        </div>
        {isTtProduct ? (
          <div className="min-w-0 basis-full sm:basis-[48%] md:basis-[22%] lg:basis-0 lg:flex-1 lg:min-w-0 lg:max-w-[120px] xl:max-w-[145px] min-[1464px]:max-w-[170px]">
            <EntityPickerField
              label="TT Deal"
              value={String(
                dealCoverSnapshot?.label ??
                  dealCoverSnapshot?.code ??
                  dealCoverSnapshot?.name ??
                  ''
              )}
              placeholder="Select deal"
              disabled={disabled || !productId}
              onClick={() => {
                if (!isCompleteValidPanNumber(passengerPanNumber)) {
                  toast.error(
                    'Enter a valid passenger PAN before selecting a TT deal.'
                  );
                  return;
                }
                setTtDealPickerOpen(true);
              }}
              buttonPosition="bottom"
            />
          </div>
        ) : null}
        {showCardField && !isEmBulkSale ? (
          <div className="min-w-0 basis-full sm:basis-[48%] md:basis-[22%] lg:basis-0 lg:flex-1 lg:min-w-0 lg:max-w-[120px] xl:max-w-[145px] min-[1464px]:max-w-[170px]">
            <EntityPickerField
              label={isEmPurchase ? 'Sold CARD' : 'CARD'}
              value={String(
                cardSnapshot?.maskedCardNumber ?? cardSnapshot?.series ?? ''
              )}
              placeholder={
                isEmPurchase ? 'Select sold card' : 'Select card'
              }
              disabled={
                disabled || (!isEmPurchase && !issuerPartyProfileId)
              }
              onClick={() => setCardPickerOpen(true)}
              buttonPosition="bottom"
            />
          </div>
        ) : null}
        <div className="relative min-w-[160px] basis-full sm:basis-[48%] md:basis-[30%] lg:basis-0 lg:flex-1 lg:min-w-0">
          <FormFieldInput
            name={fieldPath('rate')}
            label="Rate"
            type="number"
            step={`0.${'0'.repeat(PURCHASE_RATE_DECIMALS - 1)}1`}
            maxDecimalPlaces={PURCHASE_RATE_DECIMALS}
            valueTransform="none"
            disabled={disabled || !rateEditable}
            onChange={() => {
              hasManualRateChangeRef.current = true;
            }}
            classes={{ container: 'w-full' }}
          />
          {hasCurrencyProductSelection && (
            <div className="mt-1 space-y-0.5 text-[11px] leading-tight text-text-tertiary">
              {selectedSidePreview?.baseRate ? (
                <div>
                  Base {pricingSideLabel.toLowerCase()} rate:{' '}
                  {formatRangeValue(selectedSidePreview.baseRate)}
                </div>
              ) : null}
              {hasSideRange ? (
                <>
                  <div>
                    {pricingSideLabel} min: {formatRangeValue(sideMinRate)}
                  </div>
                  <div>
                    {pricingSideLabel} max: {formatRangeValue(sideMaxRate)}
                  </div>
                </>
              ) : (
                <div>
                  No {pricingSideLabel.toLowerCase()} min/max configured for
                  this product-currency pair.
                </div>
              )}
            </div>
          )}
          {isEmPurchase && currencyId ? (
            <div className="mt-1 space-y-0.5 text-[11px] leading-tight text-text-tertiary">
              <div>
                Base sale price:{' '}
                {baseSaleRateQuery.isLoading
                  ? '…'
                  : formatRangeValue(String(baseSaleRate))}
              </div>
              {Number.isFinite(Number(rateValue)) &&
              baseSaleRate > 0 &&
              Number(rateValue) > baseSaleRate ? (
                <div className="text-error-600">
                  Rate cannot exceed base sale price
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="min-w-0 basis-[46%] sm:basis-[22%] md:basis-[14%] lg:basis-auto lg:flex-none lg:w-[40px] lg:min-w-[40px] lg:max-w-[40px]">
          <FormFieldInput
            name={fieldPath('per')}
            label="Per"
            readOnly
            classes={{ container: 'w-full' }}
          />
        </div>
        <div className="min-w-[160px] basis-full sm:basis-[48%] md:basis-[30%] lg:basis-0 lg:flex-1 lg:min-w-0">
          <FormFieldInput
            name={fieldPath('total')}
            label="Total"
            readOnly
            classes={{ container: 'w-full' }}
          />
        </div>
        <div className="min-w-0 basis-[46%] sm:basis-[22%] md:basis-[14%] lg:basis-auto lg:flex-none lg:w-[55px] lg:min-w-[55px] lg:max-w-[55px]">
          <FormFieldInput
            name={fieldPath('roundOff')}
            label="Round Off"
            readOnly
            classes={{ container: 'w-full' }}
          />
        </div>
        <div className="min-w-[160px] basis-full sm:basis-[48%] md:basis-[30%] lg:basis-0 lg:flex-1 lg:min-w-0">
          <FormFieldInput
            name={fieldPath('finalAmount')}
            label="Final Amount"
            readOnly
            classes={{ container: 'w-full' }}
          />
        </div>
        <div className="min-w-0 basis-[46%] sm:basis-[31%] md:basis-[18%] lg:basis-auto lg:flex-none lg:w-[80px] lg:min-w-[80px] lg:max-w-[80px]">
          <FormFieldInput
            name={fieldPath('commission')}
            label="Commission"
            readOnly
            classes={{ container: 'w-full' }}
          />
        </div>
      </div>
      {isCardProduct ? (
        <div className="mt-2 flex items-center gap-4 px-1">
          <FormFieldCheckbox
            name={fieldPath('isReload')}
            label="Reload"
            disabled={disabled}
            onChange={() => {
              form.setValue(fieldPath('cardId'), '', {
                shouldDirty: true,
                shouldValidate: true,
              });
              form.setValue(fieldPath('cardSnapshot'), null, {
                shouldDirty: true,
              });
              setCardPickerOpen(false);
            }}
          />
          <span className="text-xs text-text-tertiary">
            {isSaleCardProduct
              ? PURCHASE_TRANSACTION_TEXT.cardSaleHint
              : PURCHASE_TRANSACTION_TEXT.cardPurchaseHint}
          </span>
        </div>
      ) : null}
      {isEmPurchase || isTpPurchase ? (
        <div className="mt-2 flex items-center gap-4 px-1">
          <FormFieldCheckbox
            name={fieldPath('autoSurrender')}
            label="Auto surrender to HO"
            disabled={disabled}
          />
          <span className="text-xs text-text-tertiary">
            {isTpPurchase
              ? PURCHASE_TRANSACTION_TEXT.tpSurrenderHint
              : PURCHASE_TRANSACTION_TEXT.emSurrenderHint}
          </span>
        </div>
      ) : null}
      {isEmBulkSale ? (
        <div className="mt-2 px-1">
          <span className="text-xs text-text-tertiary">
            {PURCHASE_TRANSACTION_TEXT.emBulkSaleHint}
          </span>
        </div>
      ) : null}
      {isTtProduct ? (
        <div className="mt-2 px-1">
          <span className="text-xs text-text-tertiary">
            {PURCHASE_TRANSACTION_TEXT.ttDealHint}
          </span>
        </div>
      ) : null}
      <SelectPartyProfiles
        open={issuerPickerOpen}
        types={PartyProfileTypeEnum.CARD_ISSUER_PROFILE}
        allowedProfileIds={
          selectedProduct?.issuerProfileIds?.length
            ? selectedProduct.issuerProfileIds
            : undefined
        }
        queryParams={branchId ? { branchId } : undefined}
        selectable
        multiple={false}
        title={
          isTtProduct
            ? 'Select TT issuer'
            : isTpProduct
              ? 'Select TP issuer'
              : 'Select CARD issuer'
        }
        description={
          isTtProduct
            ? 'Select an approved active issuer linked to this TT product.'
            : isTpProduct
              ? 'Select an approved active issuer linked to this TP product.'
              : 'Select an approved active CARD issuer linked to this CARD product.'
        }
        onClose={() => setIssuerPickerOpen(false)}
        onContinue={(profiles: IPartyProfile[]) => {
          const profile = profiles[0];
          if (!profile) return;
          form.setValue(fieldPath('issuerPartyProfileId'), profile.id, {
            shouldDirty: true,
            shouldValidate: true,
          });
          form.setValue(
            fieldPath('issuerPartyProfileSnapshot'),
            { id: profile.id, code: profile.code, name: profile.name },
            { shouldDirty: true }
          );
          form.setValue(fieldPath('cardId'), '', {
            shouldDirty: true,
            shouldValidate: true,
          });
          form.setValue(fieldPath('cardSnapshot'), null, { shouldDirty: true });
          if (isEmBulkSale) {
            form.setValue(fieldPath('quantity'), '', {
              shouldDirty: true,
              shouldValidate: true,
            });
          }
          setCardPickerOpen(false);
          setIssuerPickerOpen(false);
        }}
      />
      <SelectCardStockCards
        open={cardPickerOpen}
        mode={
          isEmPurchase
            ? 'sold'
            : isEmBulkSale
              ? 'em-units'
              : isReload
                ? 'reload'
                : 'available'
        }
        multiCurrency={isMultiCurrencyCard}
        branchId={String(branchId || '')}
        passengerId={passengerId}
        currencyId={String(currencyId || '')}
        productId={String(productId || '')}
        issuerPartyProfileId={String(issuerPartyProfileId || '')}
        onClose={() => setCardPickerOpen(false)}
        onContinue={(card: CardStockSelectableCard) => {
          form.setValue(fieldPath('cardId'), card.id, {
            shouldDirty: true,
            shouldValidate: true,
          });
          form.setValue(
            fieldPath('cardSnapshot'),
            {
              id: card.id,
              series: card.series,
              kitNumber: card.kitNumber,
              maskedCardNumber: card.maskedCardNumber,
              denomination: card.denomination,
              amount: card.amount,
              expirationDate: card.expirationDate,
            },
            { shouldDirty: true }
          );
          if (isEmPurchase) {
            // Keep EM line currency (surrender currency). Do not overwrite with the
            // plastic receipt stocking currency (CMC for CM cards).
            if (card.issuerPartyProfileId) {
              form.setValue(
                fieldPath('issuerPartyProfileId'),
                card.issuerPartyProfileId,
                { shouldDirty: true, shouldValidate: true }
              );
            }
            // FE amount stays user-editable for EM surrender.
          } else if (isEmBulkSale) {
            form.setValue(fieldPath('quantity'), String(card.amount ?? ''), {
              shouldDirty: true,
              shouldValidate: true,
            });
          } else if (!isSaleCardProduct) {
            form.setValue(fieldPath('quantity'), card.denomination, {
              shouldDirty: true,
              shouldValidate: true,
            });
          }
          setCardPickerOpen(false);
        }}
      />
      <DealCoverSelectModal
        open={ttDealPickerOpen}
        branchId={String(branchId || '')}
        productId={String(productId || '')}
        passengerPan={String(passengerPanNumber ?? '')}
        excludeDealIds={(allTransactions ?? [])
          .map((row, index) =>
            index === rowIndex ? '' : String(row.dealCoverId || '')
          )
          .filter(Boolean)}
        onClose={() => setTtDealPickerOpen(false)}
        onContinue={(deal: IDealCoverRate) => {
          const dealProduct =
            (pricingData.products ?? []).find(
              product => product.id === deal.productId
            ) ?? null;
          const dealCurrency =
            (pricingData.currencies ?? []).find(
              currency => currency.id === deal.currencyId
            ) ?? null;
          const quietOptions = {
            shouldDirty: true,
            shouldTouch: false,
            shouldValidate: false,
          } as const;

          form.setValue(fieldPath('dealCoverId'), deal.id, quietOptions);
          form.setValue(
            fieldPath('dealCoverSnapshot'),
            {
              id: deal.id,
              code: deal.dealNo ?? deal.id,
              name: deal.dealNo ?? deal.id,
              label: deal.dealNo ?? deal.id,
              feAmount: deal.feAmount,
              passengerPan: deal.passengerPan ?? null,
              passengerPanHolder: deal.passengerPanHolder ?? null,
              passengerPanDob: deal.passengerPanDob
                ? String(deal.passengerPanDob).slice(0, 10)
                : null,
              passengerPassport: deal.passengerPassport ?? null,
              passengerName: deal.passengerName ?? null,
            },
            quietOptions
          );
          form.setValue(fieldPath('productId'), deal.productId, quietOptions);
          form.setValue(
            fieldPath('productCode'),
            dealProduct?.productCode ||
              deal.productSnapshot?.productCode ||
              deal.productSnapshot?.code ||
              'TT',
            quietOptions
          );
          form.setValue(
            fieldPath('productDescription'),
            dealProduct?.productDescription ||
              deal.productSnapshot?.productDescription ||
              deal.productSnapshot?.name ||
              '',
            quietOptions
          );
          form.setValue(
            fieldPath('maintainBlankStockOfProduct'),
            dealProduct?.maintainBlankStockOfProduct !== false,
            quietOptions
          );
          form.setValue(
            fieldPath('hasIssuerLinks'),
            (dealProduct?.issuerProfileIds?.length ?? 0) > 0,
            quietOptions
          );
          form.setValue(fieldPath('currencyId'), deal.currencyId, quietOptions);
          form.setValue(
            fieldPath('currencyCode'),
            dealCurrency?.currencyCode ||
              deal.currencySnapshot?.currencyCode ||
              deal.currencySnapshot?.code ||
              '',
            quietOptions
          );
          form.setValue(
            fieldPath('currencyName'),
            dealCurrency?.currencyName ||
              deal.currencySnapshot?.currencyName ||
              deal.currencySnapshot?.name ||
              '',
            quietOptions
          );
          form.setValue(
            fieldPath('issuerPartyProfileId'),
            deal.issuerPartyProfileId,
            quietOptions
          );
          form.setValue(
            fieldPath('issuerPartyProfileSnapshot'),
            deal.issuerPartyProfileSnapshot
              ? {
                  id: deal.issuerPartyProfileId,
                  code: deal.issuerPartyProfileSnapshot.code,
                  name: deal.issuerPartyProfileSnapshot.name,
                }
              : {
                  id: deal.issuerPartyProfileId,
                  code: '',
                  name: '',
                },
            quietOptions
          );
          form.setValue(fieldPath('quantity'), deal.feAmount, quietOptions);
          if (dealCurrency?.ratePer) {
            form.setValue(
              fieldPath('per'),
              String(dealCurrency.ratePer),
              quietOptions
            );
          }

          setTtDealPickerOpen(false);

          void applyTtDealCoverPassengerAndParty(form as never, deal).finally(
            () => {
              form.clearErrors([
                'panNumber',
                'panHolderName',
                'panDob',
                'passportNumber',
                'passportPassengerName',
                'passportIssueAt',
                'passportIssueDate',
                'passportExpiryDate',
                'countryId',
                'panHolderRelationType',
                'travelCountryId',
                'partyProfileId',
                'purposeId',
                'transactionPartyProfileType',
                fieldPath('dealCoverId'),
                fieldPath('quantity'),
                fieldPath('productId'),
                fieldPath('currencyId'),
                fieldPath('issuerPartyProfileId'),
              ]);
            }
          );
        }}
      />
    </TransactionItemRowShell>
  );
};

export default PurchaseTransactionRowCell;
