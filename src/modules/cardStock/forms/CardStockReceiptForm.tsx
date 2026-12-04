import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  useController,
  useFieldArray,
  useFormContext,
  useWatch,
  type FieldPath,
} from 'react-hook-form';
import toast from 'react-hot-toast';
import {
  Button,
  CardSection,
  Table,
  type TableColumnDef,
} from '@/components/ui';
import { Loader } from '@/components/ui/loader';
import {
  Form,
  FormFieldDatePicker,
  FormFieldInput,
  FormFieldSelect,
} from '@/components/forms';
import type { AsyncSelectOption, AsyncSelectResponse } from '@/components/ui';
import { useAuth } from '@/lib/AuthContext';
import { transactionPoliciesApi } from '@/api/transactionPolicies';
import {
  useGetBranchProfile,
  useLoadBranchOptions,
} from '@/modules/branchProfile/hooks';
import { getTransactionDatePolicy } from '@/modules/transactionPolicies/utils/transactionDatePolicy';
import type { ICurrencyProfile } from '@/modules/currencyProfile/types';
import type { IPartyProfile } from '@/modules/partyProfiles/types';
import { PartyProfileTypeEnum } from '@/modules/partyProfiles/types';
import { SelectPartyProfiles } from '@/modules/partyProfiles/components';
import type { IProductProfile } from '@/modules/productProfile/types';
import { isMultiCurrencyCardProduct } from '@/modules/purchase/utils/purchaseUtils';
import { createCardStockSchema } from '../schema';
import { resolveCardNumberLength } from '../utils/cardNumberValidation';
import type {
  CardStockFormProps,
  ICardStockFormCard,
  ICardStockFormValues,
} from '../types';
import {
  CARD_STOCK_FIXED_DENOMINATION,
  CARD_STOCK_SUBMIT_TEXT,
} from '../constants/cardStockConstants';

import {
  cardStockDenominationAmount,
  emptyCard,
  emptyItem,
  toReceiptPayload,
} from '../utils/cardStockUtils';
import {
  filterCardStockCurrenciesByProduct,
  toCardStockCurrencyOptions,
} from '../utils/cardStockCurrencyUtils';
import { useCardStockReferences } from '../hooks';
import { CardStockUploadSection } from '../components/CardStockUploadSection';
import { yupResolver } from '@hookform/resolvers/yup';

const collectFormErrorMessages = (
  value: unknown,
  messages: string[] = []
): string[] => {
  if (!value || typeof value !== 'object') return messages;
  if ('message' in value) {
    const message = String(
      (value as { message?: unknown }).message ?? ''
    ).trim();
    if (message) messages.push(message);
  }
  Object.values(value as Record<string, unknown>).forEach(child => {
    collectFormErrorMessages(child, messages);
  });
  return messages;
};

const CardStockFormDebug = () => {
  const { formState } = useFormContext<ICardStockFormValues>();

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    if (Object.keys(formState.errors).length === 0) {
      console.info('[CARD STOCK] form validation is clear', {
        isValid: formState.isValid,
      });
      return;
    }
    console.groupCollapsed('[CARD STOCK] form validation errors');
    console.error(formState.errors);
    console.info('isValid:', formState.isValid);
    console.groupEnd();
  }, [formState.errors, formState.isValid]);

  return null;
};

const CardStockTransactionDateSync = ({
  transactionDate,
  readOnly,
}: {
  transactionDate: string;
  readOnly: boolean;
}) => {
  const form = useFormContext<ICardStockFormValues>();

  useEffect(() => {
    if (readOnly || !transactionDate) return;
    if (form.getValues('receiptDate') !== transactionDate) {
      form.setValue('receiptDate', transactionDate, {
        shouldDirty: false,
        shouldTouch: false,
        shouldValidate: true,
      });
    }
  }, [form, readOnly, transactionDate]);

  return null;
};

const loadStaticOptions =
  (options: AsyncSelectOption[]) =>
  async (inputValue: string): Promise<AsyncSelectResponse> => ({
    options: inputValue
      ? options.filter(option =>
          option.label.toLowerCase().includes(inputValue.toLowerCase())
        )
      : options,
  });

const StaticFormFieldSelect = ({
  name,
  label,
  options,
  disabled,
  isLoading,
  onValueChange,
}: {
  name: string;
  label: string;
  options: AsyncSelectOption[];
  disabled?: boolean;
  isLoading?: boolean;
  onValueChange?: (value: string | string[] | null) => void;
}) => {
  const loadOptions = useMemo(() => loadStaticOptions(options), [options]);
  return (
    <FormFieldSelect
      name={name}
      label={label}
      loadOptions={loadOptions}
      defaultOptions={true}
      isLoading={isLoading}
      disabled={disabled || isLoading}
      onValueChange={onValueChange}
    />
  );
};

const CardStockHeaderIssuerSync = ({
  products,
}: {
  products: IProductProfile[];
}) => {
  const form = useFormContext<ICardStockFormValues>();
  const headerIssuerId = useWatch({
    control: form.control,
    name: 'issuerPartyProfileId',
  });
  const items = useWatch({ control: form.control, name: 'items' });

  useEffect(() => {
    if (!headerIssuerId) return;
    (items ?? []).forEach((item, itemIndex) => {
      if (!item?.productId) return;
      const product = products.find(
        productRecord => productRecord.id === item.productId
      );
      const allowedIssuerIds = product?.issuerProfileIds ?? [];
      if (!allowedIssuerIds.includes(headerIssuerId)) return;
      if (item.issuerPartyProfileId === headerIssuerId) return;
      form.setValue(
        `items.${itemIndex}.issuerPartyProfileId` as never,
        headerIssuerId as never,
        { shouldValidate: true }
      );
    });
  }, [form, headerIssuerId, items, products]);

  return null;
};

const CardRows = ({
  itemIndex,
  readOnly,
  issuers,
}: {
  itemIndex: number;
  readOnly: boolean;
  issuers: IPartyProfile[];
}) => {
  const form = useFormContext<ICardStockFormValues>();
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: `items.${itemIndex}.cards` as never,
  });
  const cards = useWatch({
    control: form.control,
    name: `items.${itemIndex}.cards` as never,
  }) as ICardStockFormCard[] | undefined;
  const issuerId = useWatch({
    control: form.control,
    name: `items.${itemIndex}.issuerPartyProfileId` as never,
  }) as string;
  const selectedIssuer = issuers.find(issuer => issuer.id === issuerId);
  const issuerLength = resolveCardNumberLength(
    selectedIssuer?.cardNumberLength
  );
  const allowMasking = Boolean(selectedIssuer?.allowCardNumberMasking);
  const cardCalculationKey = `${(cards ?? []).length}|${(cards ?? [])
    .map(card => card.denomination ?? '')
    .join('|')}`;

  useEffect(() => {
    const nextCards =
      (form.getValues(`items.${itemIndex}.cards` as never) as unknown as
        | ICardStockFormCard[]
        | undefined) ?? [];
    nextCards.forEach((card, cardIndex) => {
      if (!readOnly) {
        const denominationPath = `items.${itemIndex}.cards.${cardIndex}.denomination`;
        if (
          (form.getValues(denominationPath as never) as unknown as string) !==
          CARD_STOCK_FIXED_DENOMINATION
        ) {
          form.setValue(
            denominationPath as never,
            CARD_STOCK_FIXED_DENOMINATION as never,
            { shouldValidate: true }
          );
        }
      }
      const amount = cardStockDenominationAmount(
        readOnly ? card.denomination : CARD_STOCK_FIXED_DENOMINATION
      );
      const amountPath = `items.${itemIndex}.cards.${cardIndex}.amount`;
      if ((form.getValues(amountPath as never) as unknown as string) !== amount)
        form.setValue(amountPath as never, amount as never, {
          shouldValidate: true,
        });
    });
    const total = nextCards
      .reduce(
        (sum, card) =>
          sum +
          Number(
            (readOnly ? card.denomination : CARD_STOCK_FIXED_DENOMINATION) || 0
          ),
        0
      )
      .toFixed(2);
    const totalPath = `items.${itemIndex}.feAmount`;
    if ((form.getValues(totalPath as never) as unknown as string) !== total)
      form.setValue(totalPath as never, total as never, {
        shouldValidate: true,
      });
  }, [cardCalculationKey, itemIndex, form, readOnly]);

  const columns = useMemo<TableColumnDef<{ id: string }>[]>(
    () => [
      {
        id: 'series',
        header: 'Series',
        cell: ({ row }) => (
          <FormFieldInput
            name={`items.${itemIndex}.cards.${row.index}.series`}
            label=""
            disabled={readOnly}
            maxLength={4}
          />
        ),
      },
      {
        id: 'kitNumber',
        header: 'Kit Number',
        cell: ({ row }) => (
          <FormFieldInput
            name={`items.${itemIndex}.cards.${row.index}.kitNumber`}
            label=""
            disabled={readOnly}
          />
        ),
      },
      {
        id: 'cardNumber',
        header: 'Card Number',
        cell: ({ row }) => (
          <FormFieldInput
            name={`items.${itemIndex}.cards.${row.index}.cardNumber`}
            label=""
            disabled={readOnly}
            maxLength={issuerLength}
            placeholder={
              allowMasking
                ? `${issuerLength} digits or mask`
                : `${issuerLength} digits`
            }
          />
        ),
      },
      {
        id: 'denomination',
        header: 'Denomination',
        cell: ({ row }) => (
          <FormFieldInput
            name={`items.${itemIndex}.cards.${row.index}.denomination`}
            label=""
            type="number"
            disabled
          />
        ),
      },
      {
        id: 'amount',
        header: 'Amount',
        cell: ({ row }) => (
          <FormFieldInput
            name={`items.${itemIndex}.cards.${row.index}.amount`}
            label=""
            type="number"
            disabled
          />
        ),
      },
      {
        id: 'expirationDate',
        header: 'Expiration',
        cell: ({ row }) => (
          <FormFieldDatePicker
            name={`items.${itemIndex}.cards.${row.index}.expirationDate`}
            label=""
            dateFormat="dd/MM/yyyy"
            disabled={readOnly}
            minDate={new Date()}
          />
        ),
      },
      {
        id: 'remove',
        header: '',
        cell: ({ row }) =>
          !readOnly && fields.length > 1 ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => remove(row.index)}
            >
              Remove
            </Button>
          ) : null,
      },
    ],
    [allowMasking, fields.length, itemIndex, issuerLength, readOnly, remove]
  );

  return (
    <div className="space-y-3 rounded-md border border-border-secondary bg-surface-secondary/40 p-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold text-text-primary">
          Cards for this item
        </p>
        {!readOnly && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => append(emptyCard() as never)}
          >
            Add Card
          </Button>
        )}
      </div>
      <div className="overflow-x-auto">
        <Table
          columns={columns}
          data={fields}
          enableSorting={false}
          enableFiltering={false}
          enablePagination={false}
          enableRowSelection={false}
          enableColumnVisibility={false}
          loading={false}
          className="min-w-[1050px] table-fixed"
          emptyMessage="No cards added yet"
          getRowId={row => row.id}
        />
      </div>
    </div>
  );
};

const ReceiptItems = ({
  readOnly,
  currencies,
  currenciesLoading,
  products,
  issuers,
}: {
  readOnly: boolean;
  currencies: ICurrencyProfile[];
  currenciesLoading: boolean;
  products: IProductProfile[];
  issuers: IPartyProfile[];
}) => {
  const form = useFormContext<ICardStockFormValues>();
  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'items',
  });
  const items = useWatch({ control: form.control, name: 'items' });
  const total = (items ?? [])
    .reduce((sum, item) => sum + Number(item.feAmount || 0), 0)
    .toFixed(2);
  useEffect(() => {
    if (form.getValues('totalFeAmount') !== total)
      form.setValue('totalFeAmount', total, { shouldValidate: true });
  }, [form, total]);

  return (
    <CardSection heading="Transaction Items" className="space-y-4">
      <div className="space-y-5">
        {fields.map((field, itemIndex) => {
          const item = items?.[itemIndex];
          const product = products.find(
            productRecord => productRecord.id === item?.productId
          );
          const isMultiCurrency = isMultiCurrencyCardProduct(product?.productCode);
          const itemCurrencies = filterCardStockCurrenciesByProduct(
            currencies,
            product?.productCode
          );
          const issuerOptions = (
            product
              ? issuers.filter(issuer =>
                  product.issuerProfileIds?.includes(issuer.id)
                )
              : issuers
          ).map(issuer => ({
            value: issuer.id,
            label: `${issuer.code} - ${issuer.name}`,
          }));
          const currencyOptions = toCardStockCurrencyOptions(itemCurrencies);
          const productOptions = products.map(productRecord => ({
            value: productRecord.id,
            label: `${productRecord.productCode} - ${productRecord.productDescription}`,
          }));
          return (
            <div
              key={field.id}
              className="space-y-4 rounded-md border border-border-primary p-3"
            >
              <div className="overflow-x-auto">
                <div className="grid min-w-[1100px] grid-cols-5 gap-3">
                  <StaticFormFieldSelect
                    name={`items.${itemIndex}.productId`}
                    label="Product Type"
                    options={productOptions}
                    disabled={readOnly}
                    onValueChange={() => {
                      const headerIssuerId = form.getValues('issuerPartyProfileId');
                      form.setValue(
                        `items.${itemIndex}.issuerPartyProfileId` as never,
                        '' as never,
                        { shouldValidate: true }
                      );
                      const nextProduct = products.find(
                        productRecord =>
                          productRecord.id ===
                          form.getValues(
                            `items.${itemIndex}.productId` as FieldPath<ICardStockFormValues>
                          )
                      );
                      if (
                        headerIssuerId &&
                        nextProduct?.issuerProfileIds?.includes(headerIssuerId)
                      ) {
                        form.setValue(
                          `items.${itemIndex}.issuerPartyProfileId` as never,
                          headerIssuerId as never,
                          { shouldValidate: true }
                        );
                      }
                      void form.trigger([
                        `items.${itemIndex}.currencyId` as never,
                        `items.${itemIndex}.productId` as never,
                      ]);
                    }}
                  />
                  <StaticFormFieldSelect
                    key={`currency-${itemIndex}-${product?.id ?? 'none'}-${isMultiCurrency ? 'cm' : 'cc'}-${currencyOptions.length}`}
                    name={`items.${itemIndex}.currencyId`}
                    label="Currency"
                    options={currencyOptions}
                    isLoading={currenciesLoading}
                    disabled={readOnly || !product}
                    onValueChange={() => {
                      void form.trigger([
                        `items.${itemIndex}.currencyId` as never,
                        `items.${itemIndex}.productId` as never,
                      ]);
                    }}
                  />
                  <FormFieldInput
                    name={`items.${itemIndex}.per`}
                    label="Per"
                    type="number"
                    disabled={readOnly}
                  />
                  <StaticFormFieldSelect
                    key={`issuer-${itemIndex}-${product?.id ?? 'none'}`}
                    name={`items.${itemIndex}.issuerPartyProfileId`}
                    label="Issuer"
                    options={issuerOptions}
                    disabled={readOnly || !product}
                  />
                  <FormFieldInput
                    name={`items.${itemIndex}.feAmount`}
                    label="FE Amount"
                    type="number"
                    disabled
                  />
                </div>
              </div>
              {!readOnly ? (
                <CardStockUploadSection
                  itemIndex={itemIndex}
                  readOnly={readOnly}
                  issuer={issuers.find(
                    issuer => issuer.id === item?.issuerPartyProfileId
                  )}
                />
              ) : null}
              <CardRows
                itemIndex={itemIndex}
                readOnly={readOnly}
                issuers={issuers}
              />
              {!readOnly && fields.length > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => remove(itemIndex)}
                >
                  Remove Item
                </Button>
              )}
            </div>
          );
        })}
      </div>
      {!readOnly && (
        <Button
          type="button"
          variant="outline"
          onClick={() => append(emptyItem())}
        >
          Add Item
        </Button>
      )}
      <div className="flex justify-end border-t border-border-primary pt-3">
        <div className="text-sm font-semibold text-text-primary">
          Total FE Amount: {total}
        </div>
      </div>
    </CardSection>
  );
};

const CardIssuerProfileField = ({
  readOnly,
  issuers,
  branchId,
}: {
  readOnly: boolean;
  issuers: IPartyProfile[];
  branchId?: string;
}) => {
  const form = useFormContext<ICardStockFormValues>();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const {
    field,
    fieldState: { error, isTouched },
  } = useController({
    control: form.control,
    name: 'issuerPartyProfileId',
  });
  const selectedIssuer = issuers.find(issuer => issuer.id === field.value);
  const showError = Boolean(
    error?.message && (isTouched || form.formState.isSubmitted)
  );

  return (
    <>
      <div className="min-w-0">
        <label className="mb-1 block text-sm font-medium text-text-primary">
          {CARD_STOCK_SUBMIT_TEXT.cardIssuerLabel}
        </label>
        <Button
          type="button"
          variant="outline"
          className={`w-full justify-start truncate ${
            showError ? 'border-error-500' : ''
          }`}
          disabled={readOnly || !branchId}
          onClick={() => setIsModalOpen(true)}
        >
          {selectedIssuer
            ? `${selectedIssuer.code} - ${selectedIssuer.name}`
            : CARD_STOCK_SUBMIT_TEXT.selectCardIssuer}
        </Button>
        {showError ? (
          <p className="mt-1 text-sm text-error-600">{error?.message}</p>
        ) : null}
      </div>
      <SelectPartyProfiles
        open={isModalOpen}
        types={PartyProfileTypeEnum.CARD_ISSUER_PROFILE}
        queryParams={branchId ? { branchId } : undefined}
        selectable
        title="Select Card Issuer Profile"
        description="Select an active and approved card issuer profile."
        initialSelectedProfiles={selectedIssuer ? [selectedIssuer] : []}
        onContinue={profiles => {
          field.onChange(profiles[0]?.id ?? '');
          void form.trigger('issuerPartyProfileId');
          setIsModalOpen(false);
        }}
        onClose={() => {
          setIsModalOpen(false);
          field.onBlur();
          if (!form.getValues('issuerPartyProfileId')) {
            void form.trigger('issuerPartyProfileId');
          }
        }}
      />
    </>
  );
};

const ReceiptHeader = ({
  readOnly,
  issuers,
  branchId,
  canSelectBranch,
  loadBranchOptions,
  transactionDatePolicy,
  onBranchChange,
}: {
  readOnly: boolean;
  issuers: IPartyProfile[];
  branchId?: string;
  canSelectBranch: boolean;
  loadBranchOptions: (
    inputValue: string,
    page?: number
  ) => Promise<AsyncSelectResponse>;
  transactionDatePolicy: ReturnType<typeof getTransactionDatePolicy>;
  onBranchChange: (value: string | string[] | null) => void;
}) => {
  const form = useFormContext<ICardStockFormValues>();
  const watchedBranchId = useWatch({ control: form.control, name: 'branchId' });
  const lastBranchIdRef = useRef(watchedBranchId || '');

  useEffect(() => {
    if (readOnly) return;
    const previous = lastBranchIdRef.current;
    lastBranchIdRef.current = watchedBranchId || '';
    if (!previous || previous === (watchedBranchId || '')) return;
    form.setValue('issuerPartyProfileId', '', {
      shouldDirty: true,
      shouldTouch: false,
      shouldValidate: false,
    });
    form.clearErrors('issuerPartyProfileId');
  }, [form, readOnly, watchedBranchId]);

  return (
    <CardSection heading="Receipt Stock" className="space-y-4">
      <div className="grid gap-3 md:grid-cols-4">
        <FormFieldSelect
          name="branchId"
          label="Branch"
          loadOptions={loadBranchOptions}
          defaultOptions={true}
          pagination
          disabled={readOnly || !canSelectBranch}
          onValueChange={onBranchChange}
        />
        <FormFieldDatePicker
          name="receiptDate"
          label="Transaction Date"
          dateFormat="dd/MM/yyyy"
          disabled={readOnly || !transactionDatePolicy.canPunchTransactions}
          minDate={transactionDatePolicy.minDate}
          maxDate={transactionDatePolicy.maxDate}
        />
        <FormFieldInput
          name="transactionNumber"
          label="Transaction Number"
          disabled
          placeholder="Generated by account numbering"
        />
        <CardIssuerProfileField
          readOnly={readOnly}
          issuers={issuers}
          branchId={branchId || watchedBranchId}
        />
      </div>
      <p className="text-xs text-text-secondary">
        CARD products CC (single currency) and CM (multi-currency). CM stocks
        under only-stocking currencies with product allowed CM. Each card row
        represents one card.
      </p>
    </CardSection>
  );
};

export const CardStockReceiptForm = ({
  initialValues,
  readOnly = false,
  footerActions,
  onSubmit,
}: CardStockFormProps) => {
  const navigate = useNavigate();
  const { user, policyContext, activeBranchId } = useAuth();
  const canSelectBranch = Boolean(
    user?.isAdmin || user?.isHo || user?.isHoStaff
  );
  const [selectedBranchId, setSelectedBranchId] = useState(
    initialValues.branchId
  );
  const references = useCardStockReferences(selectedBranchId);
  const loadBranchOptionsBase = useLoadBranchOptions({ activeOnly: true });
  const { data: selectedBranch } = useGetBranchProfile(selectedBranchId);
  const loadBranchOptions = useCallback(
    async (inputValue: string, page = 1) => {
      const result = await loadBranchOptionsBase(inputValue, page);
      const options = canSelectBranch
        ? [...result.options]
        : result.options.filter(option => option.value === activeBranchId);

      if (page === 1 && selectedBranch) {
        const selectedOption = {
          value: selectedBranch.id,
          label: `${selectedBranch.code} - ${selectedBranch.name}`,
        };
        if (!options.some(option => option.value === selectedOption.value)) {
          options.unshift(selectedOption);
        }
      }

      return {
        options,
        hasMore: canSelectBranch ? Boolean(result.hasMore) : false,
      };
    },
    [activeBranchId, canSelectBranch, loadBranchOptionsBase, selectedBranch]
  );
  const selectedBranchPolicy = useQuery({
    queryKey: ['card-stock', 'transaction-date-policy', selectedBranchId],
    queryFn: () => transactionPoliciesApi.getPolicyContext(selectedBranchId),
    enabled: Boolean(selectedBranchId),
  });
  const selectedPolicyContext =
    selectedBranchPolicy.data ??
    (selectedBranchId === activeBranchId ? policyContext : null);
  const transactionDatePolicy = useMemo(
    () => getTransactionDatePolicy(selectedPolicyContext),
    [selectedPolicyContext]
  );
  const defaultValues = useMemo(
    () => ({
      ...initialValues,
      receiptDate: readOnly
        ? initialValues.receiptDate
        : transactionDatePolicy.defaultTransactionDate,
    }),
    [initialValues, readOnly, transactionDatePolicy.defaultTransactionDate]
  );
  const cardStockSchema = useMemo(
    () =>
      createCardStockSchema(
        references.issuers,
        references.currencies,
        references.products
      ),
    [references.currencies, references.issuers, references.products]
  );
  const formSubmit = async (values: ICardStockFormValues) => {
    try {
      await onSubmit(toReceiptPayload(values));
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : CARD_STOCK_SUBMIT_TEXT.validationFailed
      );
    }
  };
  const isSubmitDisabled =
    !readOnly &&
    (!selectedBranchId ||
      selectedBranchPolicy.isPending ||
      !transactionDatePolicy.canPunchTransactions);
  const submitMessage = useMemo(() => {
    if (readOnly) return '';
    if (!selectedBranchId) return CARD_STOCK_SUBMIT_TEXT.blockedNoBranch;
    if (selectedBranchPolicy.isPending)
      return CARD_STOCK_SUBMIT_TEXT.blockedLoadingPolicy;
    if (!transactionDatePolicy.canPunchTransactions) {
      return (
        transactionDatePolicy.helperText ||
        CARD_STOCK_SUBMIT_TEXT.blockedCannotPunch
      );
    }
    return '';
  }, [
    readOnly,
    selectedBranchId,
    selectedBranchPolicy.isPending,
    transactionDatePolicy.canPunchTransactions,
    transactionDatePolicy.helperText,
  ]);
  useEffect(() => {
    if (!import.meta.env.DEV || readOnly) return;
    console.info('[CARD STOCK] transaction date policy', transactionDatePolicy);
  }, [readOnly, transactionDatePolicy]);

  if (references.isLoading) return <Loader />;

  return (
    <Form<ICardStockFormValues>
      id="card-stock-receipt-form"
      defaultValues={defaultValues}
      resolver={yupResolver(cardStockSchema) as never}
      mode="onChange"
      onSubmit={formSubmit}
      onError={errors => {
        const messages = collectFormErrorMessages(errors);
        if (import.meta.env.DEV) {
          console.error(
            '[CARD STOCK] submit blocked by validation errors',
            errors,
            messages
          );
        }
        toast.error(messages[0] ?? CARD_STOCK_SUBMIT_TEXT.validationFailed);
      }}
      footer={{
        submitLabel: 'Submit Receipt Stock',
        showSubmit: !readOnly,
        isSubmitDisabled,
        submitMessage: submitMessage || undefined,
        ...(readOnly
          ? {
              backLabel: CARD_STOCK_SUBMIT_TEXT.back,
              onBackClick: () => navigate('/card-stock'),
            }
          : {
              onCancel: () => navigate('/card-stock'),
            }),
        actions: footerActions,
      }}
    >
      <CardStockFormDebug />
      <CardStockTransactionDateSync
        readOnly={readOnly}
        transactionDate={transactionDatePolicy.defaultTransactionDate}
      />
      <CardStockHeaderIssuerSync products={references.products} />
      <ReceiptHeader
        readOnly={readOnly}
        issuers={references.issuers}
        branchId={selectedBranchId}
        canSelectBranch={canSelectBranch}
        loadBranchOptions={loadBranchOptions}
        transactionDatePolicy={transactionDatePolicy}
        onBranchChange={value => {
          const nextBranch = typeof value === 'string' ? value : '';
          setSelectedBranchId(nextBranch);
        }}
      />
      <ReceiptItems
        readOnly={readOnly}
        currencies={references.currencies}
        currenciesLoading={references.currenciesLoading}
        products={references.products}
        issuers={references.issuers}
      />
    </Form>
  );
};

export default CardStockReceiptForm;
