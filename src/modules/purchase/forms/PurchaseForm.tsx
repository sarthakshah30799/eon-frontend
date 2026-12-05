import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { Resolver } from 'react-hook-form';
import { useFormContext, useWatch } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { getFirstFormError } from '@/utils';
import { Button, CardSection } from '@/components/ui';
import {
  Form,
  FormFieldPurposeSelect,
  FormFieldDatePicker,
  FormFieldSelect,
  TransactionAdditionalChargesFieldArray,
  TransactionPaymentDetailsFieldArray,
} from '@/components/forms';
import { documentProfileApi } from '@/api/documentProfile';
import { transactionsApi } from '@/api/transactions';
import { DocumentRequirementCard } from '@/modules/documentProfiles/components/DocumentRequirementCard';
import type { IDocumentProfileFile } from '@/modules/documentProfiles/types';
import { SelectCurrencyProfiles } from '@/modules/currencyProfile/components';
import { useGetBranchProfile } from '@/modules/branchProfile/hooks/useGetBranchProfile';
import { useGetPartyProfile } from '@/modules/partyProfiles/hooks';
import type { PartyProfileType } from '@/modules/partyProfiles/types';
import {
  getPurchasePageEntityType,
  getPurchasePageTitle,
  getPurchasePurposePartyProfileType,
  isCorporateIndividualPurchasePage,
  type PurchasePageType,
} from '@/pages/purchase/[slug]/purchasePage.enum';
import type {
  IPurchaseDraftDocumentAttachment,
  IPurchaseFormValues,
  IPurchasePricingData,
  IPurchaseTransactionDocument,
} from '../types/purchaseTypes';
import type {
  ITransactionEntity,
  TransactionAllowedPaymentMethod,
} from '@/modules/transactions';
import { createPurchaseFormSchema } from '../schema/purchaseSchema';
import { PurchaseAgentProfileField } from '../components/PurchaseAgentProfileField';
import { PurchaseBookReferenceField } from '../components/PurchaseBookReferenceField';
import { PurchasePartyProfileField } from '../components/PurchasePartyProfileField';
import { PurchaseReferenceNumberField } from '../components/PurchaseReferenceNumberField';
import { PurchaseWorkplaceFields } from '../components/PurchaseWorkplaceFields';
import { PurchaseRulePreviewSection } from '../components/PurchaseRulePreviewSection';
import { PurchaseCreditPreviewSection } from '../components/PurchaseCreditPreviewSection';
import {
  PurchaseCdfDeclarationModal,
  type IPurchaseCdfDeclarationValues,
} from '../components/PurchaseCdfDeclarationModal';
import { PurchaseTransactionTable } from '../components/PurchaseTransactionTable';
import { TtRemittanceModal } from '../components/TtRemittanceModal';
import { TourPassengerModal } from '../components/TourPassengerModal';
import {
  buildPurchasePrintHtml,
  getPurchasePrintCopyLabel,
} from '../utils/purchasePrintUtils';
import {
  openPrintWindow,
  toPrintBranch,
  toPrintCompany,
} from '@/modules/transactions/utils/printSnapshotUtils';
import {
  createEmptyPurchaseTransactionRow,
  formatPurchaseDecimal,
  formatTourPassengerTotals,
  getTourPassengerQuantityError,
  isTtProductCode,
  isTtRemittanceComplete,
  mapPaymentDetailsToPurchaseRulePreviewPayload,
  mapPurchaseFormValuesToSubmitPayload,
  PURCHASE_TRANSACTION_TEXT,
} from '../utils/purchaseUtils';
import { PURCHASE_PREVIEW_TEXT, PURCHASE_RULE_TEXT, PURCHASE_CREDIT_TEXT } from '../constants/purchaseConstants';
import { TOUR_PASSENGER_TEXT } from '../constants/tourPassengerConstants';
import { getTransactionDatePolicy } from '@/modules/transactionPolicies/utils/transactionDatePolicy';
import { transactionPoliciesApi } from '@/api/transactionPolicies';
import {
  TransactionLogActionEnum,
  TransactionPartyProfileTypeEnum,
  TransactionPaymentMethodEnum,
  TransactionTypeEnum,
} from '@/modules/transactions';
import { PassengerAmlVerificationModal } from '@/modules/passengers/components';
import { isCompleteValidPanNumber } from '@/modules/passengers/utils/passengerIdentityRules';
import {
  PassengerEntityTypeEnum,
  PassengerNationalityTypeEnum,
  type PassengerEntityType,
} from '@/modules/passengers/types/passengerTypes';
import type {
  IPurchaseRulePreviewRequest,
  IPurchaseRulePreviewResponse,
  ICreditPreviewRequest,
  ICreditPreviewResponse,
  ITransactionTaxPreviewResponse,
  ITransactionTcsPreviewResponse,
} from '@/modules/transactions';
import {
  usePurchaseRulePreview,
  useCreditPreview,
  useTransactionTaxPreview,
  useTransactionTcsPreview,
} from '@/modules/transactions';
import { Loader } from '@/components/ui/loader';
import { useAuth } from '@/lib/AuthContext';
import { toPageQuery } from '@/utils/paginatedList';

const ACCOUNT_PROFILE_OPTION_PAGE_SIZE = 30;

const hasNumericPreviewValue = (value: unknown) => {
  const normalized = String(value ?? '').trim();
  return normalized !== '' && Number.isFinite(Number(normalized));
};

const buildPreviewNumericValue = (value: unknown) => {
  const normalized = String(value ?? '').trim();
  return hasNumericPreviewValue(normalized) ? normalized : null;
};

interface PurchaseFormProps {
  purchasePageType: PurchasePageType | null;
  defaultValues: IPurchaseFormValues;
  pricingData: IPurchasePricingData;
  partyProfileTypes: PartyProfileType[];
  requiresApproval: boolean;
  allowNullManualBook?: boolean;
  handlingFeeControlAccountId?: string;
  defaultHandlingFeesAmount?: string;
  branchId?: string;
  branchCode?: string;
  sacCode?: string | null;
  savedTransaction?: ITransactionEntity | null;
  gstRatePercent: string;
  isFreshlyCreated?: boolean;
  readOnly?: boolean;
  isSubmitting?: boolean;
  existingDocuments?: IPurchaseTransactionDocument[];
  onSubmit: (
    values: IPurchaseFormValues,
    attachments: IPurchaseDraftDocumentAttachment[]
  ) => void | Promise<void>;
  onCancel: () => void;
  submitLabel?: string;
}

interface PurchaseFormBodyProps {
  purchasePageType: PurchasePageType | null;
  pricingData: IPurchasePricingData;
  partyProfileTypes: PartyProfileType[];
  requiresApproval: boolean;
  handlingFeeControlAccountId?: string;
  defaultHandlingFeesAmount?: string;
  branchId: string;
  branchCode: string;
  sacCode: string;
  savedTransaction: ITransactionEntity | null;
  gstRatePercent: string;
  isFreshlyCreated: boolean;
  isSubmitting: boolean;
  readOnly: boolean;
  draftDocuments: Record<string, File | null>;
  existingDocuments: IPurchaseTransactionDocument[];
  onSelectDraftDocument: (
    documentProfileId: string,
    file: File
  ) => void | Promise<void>;
  onClearDraftDocument: (documentProfileId: string) => void | Promise<void>;
  onPurchaseRuleBlockChange: (isBlocked: boolean) => void;
  onCreditBlockChange: (isBlocked: boolean) => void;
  onPurchaseRuleMetaChange: (meta: {
    allowed: boolean;
    requiresCdf: boolean;
    blockingReason: string | null;
    blockingReasons: string[];
    cdfThresholdAmount: string;
    referenceCurrencyCode: string;
  }) => void;
  onTransactionPreviewLoadingChange: (isLoading: boolean) => void;
  onBranchChange?: (branchId: string) => void;
  transactionDatePolicy: ReturnType<typeof getTransactionDatePolicy>;
}

const PurchaseFormBody = ({
  purchasePageType,
  pricingData,
  partyProfileTypes,
  requiresApproval,
  handlingFeeControlAccountId,
  defaultHandlingFeesAmount,
  branchId,
  sacCode,
  savedTransaction,
  gstRatePercent,
  branchCode: _branchCode,
  isFreshlyCreated: _isFreshlyCreated,
  isSubmitting,
  readOnly,
  draftDocuments,
  existingDocuments,
  onSelectDraftDocument,
  onClearDraftDocument,
  onPurchaseRuleBlockChange,
  onCreditBlockChange,
  onPurchaseRuleMetaChange,
  onTransactionPreviewLoadingChange,
  onBranchChange,
  transactionDatePolicy,
}: PurchaseFormBodyProps) => {
  void _branchCode;
  void _isFreshlyCreated;
  const form = useFormContext<IPurchaseFormValues>();
  const [currencyPickerState, setCurrencyPickerState] = useState<{
    rowIndex: number;
    allowedCurrencyIds: string[];
  } | null>(null);
  const [isPassengerAmlModalOpen, setIsPassengerAmlModalOpen] = useState(false);
  const [isTtRemittanceModalOpen, setIsTtRemittanceModalOpen] = useState(false);
  const [isTourPassengerModalOpen, setIsTourPassengerModalOpen] = useState(false);
  const [hasPrintedOnce, setHasPrintedOnce] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const isReadOnly = isSubmitting || readOnly;
  const isCombinedPartyProfilePage =
    isCorporateIndividualPurchasePage(purchasePageType);
  const partyProfileApplyTax = useWatch({
    control: form.control,
    name: 'partyProfileApplyTax',
  });
  const transactionPartyProfileType = useWatch({
    control: form.control,
    name: 'transactionPartyProfileType',
  });
  const resolvedTransactionPartyProfileType =
    transactionPartyProfileType || null;
  const passengerEntityType = useWatch({
    control: form.control,
    name: 'entityType',
  });
  const partyProfileId = useWatch({
    control: form.control,
    name: 'partyProfileId',
  });
  const agentProfileId = useWatch({
    control: form.control,
    name: 'agentProfileId',
  });
  const cashierUserId = useWatch({
    control: form.control,
    name: 'cashierUserId',
  });
  const passengerInfoCaptured = useWatch({
    control: form.control,
    name: 'passengerInfoCaptured',
  });
  const passengerId = useWatch({
    control: form.control,
    name: 'passengerId',
  });
  const panNumber = useWatch({
    control: form.control,
    name: 'panNumber',
  });
  const transactions = useWatch({
    control: form.control,
    name: 'transactions',
  });
  const ttRemittance = useWatch({
    control: form.control,
    name: 'ttRemittance',
  });
  const transactionDate = useWatch({
    control: form.control,
    name: 'transactionDate',
  });
  const paymentDetails = useWatch({
    control: form.control,
    name: 'paymentDetails',
  });
  const watchedBranchId = useWatch({
    control: form.control,
    name: 'branchId',
  });
  const watchedCounterId = useWatch({
    control: form.control,
    name: 'counterId',
  });
  const resolvedBranchId = watchedBranchId || branchId;
  const resolvedCounterId = watchedCounterId || '';
  const hasTtItems = (transactions ?? []).some(
    row => Boolean(row?.dealCoverId) || isTtProductCode(row?.productCode)
  );
  const ttRemittanceComplete = isTtRemittanceComplete(ttRemittance);
  const hasBranch = Boolean(resolvedBranchId?.trim());
  const showPartyBlock = hasBranch || Boolean(savedTransaction);
  const previousBranchIdRef = useRef<string | null>(null);

  useEffect(() => {
    onBranchChange?.(resolvedBranchId?.trim() || '');
  }, [onBranchChange, resolvedBranchId]);

  useEffect(() => {
    if (isReadOnly) {
      return;
    }

    const nextDate = transactionDatePolicy.defaultTransactionDate;
    if (!nextDate || form.getValues('transactionDate') === nextDate) {
      return;
    }

    form.setValue('transactionDate', nextDate, {
      shouldDirty: false,
      shouldValidate: true,
    });
  }, [form, isReadOnly, transactionDatePolicy.defaultTransactionDate]);

  useEffect(() => {
    const nextBranchId = resolvedBranchId?.trim() || '';

    if (previousBranchIdRef.current === null) {
      previousBranchIdRef.current = nextBranchId;
      return;
    }

    if (previousBranchIdRef.current === nextBranchId || isReadOnly) {
      previousBranchIdRef.current = nextBranchId;
      return;
    }

    previousBranchIdRef.current = nextBranchId;

    const clearOptions = {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: false,
    } as const;

    form.setValue('partyProfileId', '', clearOptions);
    form.setValue('partyProfileCode', '', clearOptions);
    form.setValue('partyProfileName', '', clearOptions);
    form.setValue('partyProfileEmail', '', clearOptions);
    form.setValue('partyProfilePhoneNo', '', clearOptions);
    form.setValue('partyProfileAddress1', '', clearOptions);
    form.setValue('partyProfileAddress2', '', clearOptions);
    form.setValue('partyProfileAddress3', '', clearOptions);
    form.setValue('partyProfileCity', '', clearOptions);
    form.setValue('partyProfilePinCode', '', clearOptions);
    form.setValue('partyProfilePanNo', '', clearOptions);
    form.setValue('partyProfileGstNo', '', clearOptions);
    form.setValue('partyProfileGstStateName', '', clearOptions);
    form.setValue('partyProfileStateName', '', clearOptions);
    form.setValue('partyProfileContactName', '', clearOptions);
    form.setValue('partyProfileApplyTax', false, clearOptions);
    form.setValue('agentProfileId', '', clearOptions);
    form.setValue('agentProfileCode', '', clearOptions);
    form.setValue('agentProfileName', '', clearOptions);
    form.setValue(
      'transactionPartyProfileType',
      isCombinedPartyProfilePage
        ? TransactionPartyProfileTypeEnum.CORPORATE
        : '',
      clearOptions
    );
    form.setValue('purposeId', '', clearOptions);
    form.clearErrors([
      'partyProfileId',
      'agentProfileId',
      'transactionPartyProfileType',
      'purposeId',
    ]);
    form.setValue('passengerInfoCaptured', false, clearOptions);
    form.setValue('passengerId', '', clearOptions);
    form.setValue(
      'entityType',
      getPurchasePageEntityType(purchasePageType) ?? '',
      clearOptions
    );
    form.setValue('panNumber', '', clearOptions);
    form.setValue('panHolderName', '', clearOptions);
    form.setValue('panDob', '', clearOptions);
    form.setValue('passportPassengerName', '', clearOptions);
    form.setValue('passportNumber', '', clearOptions);
    form.setValue('passportIssueAt', '', clearOptions);
    form.setValue('passportIssueDate', '', clearOptions);
    form.setValue('passportExpiryDate', '', clearOptions);
    form.setValue('nationalityType', '', clearOptions);
    form.setValue('paidByPanHolderName', '', clearOptions);
  }, [
    form,
    isCombinedPartyProfilePage,
    isReadOnly,
    purchasePageType,
    resolvedBranchId,
  ]);

  const previousPartyProfileIdRef = useRef<string>(
    String(form.getValues('partyProfileId') ?? '')
  );

  useEffect(() => {
    const nextPartyId = String(partyProfileId ?? '').trim();
    const prevPartyId = previousPartyProfileIdRef.current;

    if (nextPartyId === prevPartyId) {
      return;
    }

    previousPartyProfileIdRef.current = nextPartyId;

    if (isReadOnly || !prevPartyId) {
      return;
    }

    const clearOptions = {
      shouldDirty: true,
      shouldTouch: false,
      shouldValidate: false,
    } as const;

    form.setValue('passengerInfoCaptured', false, clearOptions);
    form.setValue('passengerId', '', clearOptions);
    form.setValue('panNumber', '', clearOptions);
    form.setValue('panHolderName', '', clearOptions);
    form.setValue('panDob', '', clearOptions);
    form.setValue('passportPassengerName', '', clearOptions);
    form.setValue('passportNumber', '', clearOptions);
    form.setValue('passportIssueAt', '', clearOptions);
    form.setValue('passportIssueDate', '', clearOptions);
    form.setValue('passportExpiryDate', '', clearOptions);
    form.setValue('nationalityType', '', clearOptions);
    form.setValue('residentStatus', '', clearOptions);
    form.setValue('countryId', '', clearOptions);
    form.setValue('stateId', '', clearOptions);
    form.setValue('locationId', '', clearOptions);
    form.setValue('city', '', clearOptions);
    form.setValue('address1', '', clearOptions);
    form.setValue('address2', '', clearOptions);
    form.setValue('email', '', clearOptions);
    form.setValue('contactNo', '', clearOptions);
    form.setValue('panHolderRelationType', '', clearOptions);
    form.setValue('paidByPanNumber', '', clearOptions);
    form.setValue('paidByPanHolderName', '', clearOptions);
    form.setValue('paidByPanDob', '', clearOptions);
    form.setValue('gstNumber', '', clearOptions);
    form.setValue('gstStateId', '', clearOptions);
    form.setValue('arrivalDate', '', clearOptions);
    form.setValue('isPep', false, clearOptions);
  }, [form, isReadOnly, partyProfileId]);

  const resolvedPassengerEntityType =
    isCombinedPartyProfilePage &&
    transactionPartyProfileType === TransactionPartyProfileTypeEnum.INDIVIDUAL
      ? PassengerEntityTypeEnum.INDIVIDUAL
      : isCombinedPartyProfilePage
        ? PassengerEntityTypeEnum.CORPORATE
        : (passengerEntityType as PassengerEntityType | '' | null) || null;
  const additionalChargeAccountQuery = useMemo(
    () => ({
      ...toPageQuery(1, ACCOUNT_PROFILE_OPTION_PAGE_SIZE),
      active: true,
    }),
    []
  );
  const paymentAccountQuery = useMemo(
    () => ({
      ...toPageQuery(1, ACCOUNT_PROFILE_OPTION_PAGE_SIZE),
      active: true,
    }),
    []
  );
  const { data: documentProfiles = [] } = useQuery({
    queryKey: ['purchase-transaction-document-profiles', purchasePageType],
    queryFn: () =>
      documentProfileApi.resolveDocumentProfiles({
        specificationType: 'TRANSACTION',
        type: purchasePageType ?? undefined,
      }),
    enabled: Boolean(purchasePageType),
  });
  const { data: agentProfile } = useGetPartyProfile(
    String(agentProfileId || ''),
    'AGENT',
    Boolean(agentProfileId)
  );
  const {
    data: selectedPartyProfile,
    isLoading: isSelectedPartyProfileLoading,
    isFetching: isSelectedPartyProfileFetching,
  } = useGetPartyProfile(
    String(partyProfileId || ''),
    undefined,
    Boolean(partyProfileId)
  );
  const { data: branchProfile } = useGetBranchProfile(resolvedBranchId);

  const { data: nextTransactionNumber } = useQuery({
    queryKey: [
      'purchase-next-transaction-number',
      resolvedBranchId,
      purchasePageType,
    ],
    queryFn: () =>
      transactionsApi.getNextNumber({
        slug: purchasePageType ?? '',
        branchId: resolvedBranchId,
      }),
    enabled: Boolean(
      resolvedBranchId && purchasePageType && !savedTransaction?.number
    ),
  });
  const agentCommissionRules = useMemo(
    () => (agentProfileId ? (agentProfile?.commissionRules ?? []) : []),
    [agentProfile?.commissionRules, agentProfileId]
  );
  const transactionDocumentProfiles = documentProfiles;
  const existingDocumentsByProfileId = useMemo(
    () =>
      new Map(
        existingDocuments.map(document => [
          document.documentProfileId,
          document,
        ])
      ),
    [existingDocuments]
  );
  const additionalCharges = useWatch({
    control: form.control,
    name: 'additionalCharges',
  });
  const transactionType = useWatch({
    control: form.control,
    name: 'transactionType',
  });
  const tourPassengers = useWatch({
    control: form.control,
    name: 'tourPassengers',
  }) ?? [];
  const isPurchaseTransaction =
    transactionType === TransactionTypeEnum.PURCHASE;
  const allowCashPayment = !(
    transactionType === TransactionTypeEnum.PURCHASE &&
    resolvedPassengerEntityType === PassengerEntityTypeEnum.CORPORATE
  );
  const nationalityType = useWatch({
    control: form.control,
    name: 'nationalityType',
  });
  const sellPaymentMethodsAllowed =
    transactionType === TransactionTypeEnum.SALE &&
    nationalityType === PassengerNationalityTypeEnum.FOREIGNER
      ? ([TransactionPaymentMethodEnum.CASH] as Array<TransactionAllowedPaymentMethod>)
      : undefined;
  const purposeId = useWatch({
    control: form.control,
    name: 'purposeId',
  });
  const loanAmount = useWatch({
    control: form.control,
    name: 'loanAmount',
  });
  const declaredAmount = useWatch({
    control: form.control,
    name: 'declaredAmount',
  });
  const itrFiled = useWatch({
    control: form.control,
    name: 'itrFiled',
  });
  const tcsDeclarationAccepted = useWatch({
    control: form.control,
    name: 'tcsDeclarationAccepted',
  });
  const isProprietorship = useWatch({
    control: form.control,
    name: 'isProprietorship',
  });
  const purchaseRuleWatchValues = useWatch({
    control: form.control,
    name: [
      'passengerInfoCaptured',
      'passengerId',
      'entityType',
      'nationalityType',
      'residentStatus',
      'countryId',
      'stateId',
      'locationId',
      'city',
      'address1',
      'address2',
      'email',
      'contactNo',
      'panNumber',
      'panHolderName',
      'panDob',
      'panHolderRelationType',
      'paidByPanNumber',
      'paidByPanHolderName',
      'paidByPanDob',
      'gstNumber',
      'gstStateId',
      'passportPassengerName',
      'passportNumber',
      'passportIssueAt',
      'passportIssueDate',
      'passportExpiryDate',
      'arrivalDate',
      'isPep',
      'otherDocuments',
      'transactions',
      'additionalCharges',
    ] as const,
  });
  const [
    purchaseRulePassengerInfoCaptured,
    purchaseRulePassengerId,
    purchaseRuleEntityType,
    purchaseRuleNationalityType,
    purchaseRuleResidentStatus,
    purchaseRuleCountryId,
    purchaseRuleStateId,
    purchaseRuleLocationId,
    purchaseRuleCity,
    purchaseRuleAddress1,
    purchaseRuleAddress2,
    purchaseRuleEmail,
    purchaseRuleContactNo,
    purchaseRulePanNumber,
    purchaseRulePanHolderName,
    purchaseRulePanDob,
    purchaseRulePanHolderRelationType,
    purchaseRulePaidByPanNumber,
    purchaseRulePaidByPanHolderName,
    purchaseRulePaidByPanDob,
    purchaseRuleGstNumber,
    purchaseRuleGstStateId,
    purchaseRulePassportPassengerName,
    purchaseRulePassportNumber,
    purchaseRulePassportIssueAt,
    purchaseRulePassportIssueDate,
    purchaseRulePassportExpiryDate,
    purchaseRuleArrivalDate,
    purchaseRuleIsPep,
    purchaseRuleOtherDocuments,
    purchaseRuleTransactions,
    purchaseRuleAdditionalCharges,
  ] = purchaseRuleWatchValues;

  useEffect(() => {
    if (
      !purchaseRulePassengerInfoCaptured ||
      !purchaseRulePassportExpiryDate ||
      !transactionDate
    ) {
      return;
    }
    const expiryDate = new Date(purchaseRulePassportExpiryDate);
    const txDate = new Date(transactionDate);
    if (!Number.isNaN(expiryDate.getTime()) && !Number.isNaN(txDate.getTime())) {
      const minExpiry = new Date(txDate);
      minExpiry.setUTCMonth(minExpiry.getUTCMonth() + 3);
      if (expiryDate <= minExpiry) {
        form.setValue('passengerInfoCaptured', false, {
          shouldDirty: true,
          shouldValidate: true,
        });
        toast.error(
          'Transaction date changed: Passenger passport must be valid for more than 3 months after transaction date. Please re-verify passenger.'
        );
      }
    }
  }, [
    form,
    purchaseRulePassengerInfoCaptured,
    purchaseRulePassportExpiryDate,
    transactionDate,
  ]);
  const purchaseRulePaymentSignature = useMemo(
    () =>
      (paymentDetails ?? [])
        .map(payment => ({
          paymentMethod: String(payment.paymentMethod ?? '')
            .trim()
            .toUpperCase(),
          amount: String(payment.amount ?? '').trim(),
        }))
        .filter(payment => payment.paymentMethod || payment.amount)
        .map(payment => `${payment.paymentMethod}:${payment.amount}`)
        .join('|'),
    [paymentDetails]
  );
  const passengerInfoCapturedForRule = Boolean(
    purchaseRulePassengerInfoCaptured
  );
  const purchaseRulePreviewSignature = useMemo(
    () =>
      JSON.stringify({
        passengerInfoCapturedForRule,
        passengerId: purchaseRulePassengerId ?? '',
        entityType: purchaseRuleEntityType ?? '',
        nationalityType: purchaseRuleNationalityType ?? '',
        residentStatus: purchaseRuleResidentStatus ?? '',
        countryId: purchaseRuleCountryId ?? '',
        stateId: purchaseRuleStateId ?? '',
        locationId: purchaseRuleLocationId ?? '',
        city: purchaseRuleCity ?? '',
        address1: purchaseRuleAddress1 ?? '',
        address2: purchaseRuleAddress2 ?? '',
        email: purchaseRuleEmail ?? '',
        contactNo: purchaseRuleContactNo ?? '',
        panNumber: purchaseRulePanNumber ?? '',
        panHolderName: purchaseRulePanHolderName ?? '',
        panDob: purchaseRulePanDob ?? '',
        panHolderRelationType: purchaseRulePanHolderRelationType ?? '',
        paidByPanNumber: purchaseRulePaidByPanNumber ?? '',
        paidByPanHolderName: purchaseRulePaidByPanHolderName ?? '',
        paidByPanDob: purchaseRulePaidByPanDob ?? '',
        gstNumber: purchaseRuleGstNumber ?? '',
        gstStateId: purchaseRuleGstStateId ?? '',
        passportPassengerName: purchaseRulePassportPassengerName ?? '',
        passportNumber: purchaseRulePassportNumber ?? '',
        passportIssueAt: purchaseRulePassportIssueAt ?? '',
        passportIssueDate: purchaseRulePassportIssueDate ?? '',
        passportExpiryDate: purchaseRulePassportExpiryDate ?? '',
        arrivalDate: purchaseRuleArrivalDate ?? '',
        isPep: purchaseRuleIsPep ?? false,
        otherDocuments: purchaseRuleOtherDocuments ?? [],
        transactions: purchaseRuleTransactions ?? [],
        additionalCharges: purchaseRuleAdditionalCharges ?? [],
        paymentDetails: purchaseRulePaymentSignature,
      }),
    [
      passengerInfoCapturedForRule,
      purchaseRulePassengerId,
      purchaseRuleAddress1,
      purchaseRuleAddress2,
      purchaseRuleAdditionalCharges,
      purchaseRuleArrivalDate,
      purchaseRuleCity,
      purchaseRuleContactNo,
      purchaseRuleCountryId,
      purchaseRuleEmail,
      purchaseRuleEntityType,
      purchaseRuleGstNumber,
      purchaseRuleGstStateId,
      purchaseRuleIsPep,
      purchaseRuleLocationId,
      purchaseRuleNationalityType,
      purchaseRuleOtherDocuments,
      purchaseRulePaidByPanDob,
      purchaseRulePaidByPanHolderName,
      purchaseRulePaidByPanNumber,
      purchaseRulePanDob,
      purchaseRulePanHolderName,
      purchaseRulePanHolderRelationType,
      purchaseRulePanNumber,
      purchaseRulePassportPassengerName,
      purchaseRulePassportExpiryDate,
      purchaseRulePassportIssueAt,
      purchaseRulePassportIssueDate,
      purchaseRulePassportNumber,
      purchaseRulePaymentSignature,
      purchaseRuleResidentStatus,
      purchaseRuleStateId,
      purchaseRuleTransactions,
    ]
  );
  const hasCompleteItemPreviewRows = useMemo(
    () =>
      (transactions ?? []).every(
        transaction =>
          hasNumericPreviewValue(transaction.quantity) &&
          hasNumericPreviewValue(transaction.rate) &&
          hasNumericPreviewValue(transaction.per)
      ),
    [transactions]
  );
  const hasCompleteAdditionalChargePreviewRows = useMemo(
    () =>
      (additionalCharges ?? []).every(charge =>
        hasNumericPreviewValue(charge.amount)
      ),
    [additionalCharges]
  );
  const hasCompletePaymentPreviewRows = useMemo(
    () =>
      Array.isArray(paymentDetails) &&
      paymentDetails.length > 0 &&
      paymentDetails.every(
        payment =>
          Boolean(String(payment.paymentMethod || '').trim()) &&
          hasNumericPreviewValue(payment.amount)
      ),
    [paymentDetails]
  );
  const purchaseRulePreviewPayload = useMemo(() => {
    void purchaseRulePreviewSignature;

    if (
      !purchasePageType ||
      !passengerInfoCapturedForRule ||
      !isPurchaseTransaction
    ) {
      return null;
    }

    const payload = mapPurchaseFormValuesToSubmitPayload(
      form.getValues(),
      [],
      requiresApproval
    );

    // Submit mapping drops payment rows without accountId. Purchase-rule cash
    // limit only needs method + amount, so overlay live payment rows here.
    if (payload.transaction) {
      payload.transaction.payments =
        mapPaymentDetailsToPurchaseRulePreviewPayload(
          form.getValues('paymentDetails') ?? []
        );
    }

    return payload;
  }, [
    form,
    passengerInfoCapturedForRule,
    purchasePageType,
    requiresApproval,
    purchaseRulePreviewSignature,
    isPurchaseTransaction,
  ]);
  const purchaseRulePreviewRequest =
    useMemo<IPurchaseRulePreviewRequest | null>(() => {
      if (!purchaseRulePreviewPayload?.transaction) {
        return null;
      }

      return { transaction: purchaseRulePreviewPayload.transaction };
    }, [purchaseRulePreviewPayload]);
  const canPreviewTax = Boolean(
    resolvedBranchId &&
    partyProfileId &&
    transactionType &&
    branchProfile &&
    selectedPartyProfile &&
    hasCompleteItemPreviewRows &&
    hasCompleteAdditionalChargePreviewRows &&
    !savedTransaction?.id
  );
  // Passenger AML modal writes directly into the live form. Pause preview while it
  // is open so typing/editing does not spam purchase-rule-preview.
  const canPreviewPurchaseRule = Boolean(
    purchaseRulePreviewRequest &&
    isPurchaseTransaction &&
    resolvedBranchId &&
    partyProfileId &&
    passengerInfoCaptured &&
    branchProfile &&
    selectedPartyProfile &&
    hasCompleteItemPreviewRows &&
    hasCompleteAdditionalChargePreviewRows &&
    hasCompletePaymentPreviewRows &&
    !savedTransaction?.id &&
    !isPassengerAmlModalOpen
  );
  const {
    data: purchaseRulePreview,
    isLoading: isPurchaseRulePreviewLoading,
    isRefreshing: isPurchaseRulePreviewRefreshing,
  } = usePurchaseRulePreview(
      purchaseRulePreviewRequest,
      canPreviewPurchaseRule
    );
  const [lastPurchaseRulePreview, setLastPurchaseRulePreview] =
    useState<IPurchaseRulePreviewResponse | null>(null);
  const [lastPurchaseRulePaymentSignature, setLastPurchaseRulePaymentSignature] =
    useState(purchaseRulePaymentSignature);

  if (lastPurchaseRulePaymentSignature !== purchaseRulePaymentSignature) {
    setLastPurchaseRulePaymentSignature(purchaseRulePaymentSignature);
    if (lastPurchaseRulePreview !== null) {
      setLastPurchaseRulePreview(null);
    }
  }

  if (purchaseRulePreview) {
    if (lastPurchaseRulePreview !== purchaseRulePreview) {
      setLastPurchaseRulePreview(purchaseRulePreview);
    }
  } else if (!isPurchaseTransaction || !passengerInfoCaptured) {
    if (lastPurchaseRulePreview !== null) {
      setLastPurchaseRulePreview(null);
    }
  }

  const resolvedPurchaseRulePreview =
    purchaseRulePreview ??
    (isPassengerAmlModalOpen ? lastPurchaseRulePreview : null);

  const lockedHandlingFeeRow = useMemo(() => {
    if (!selectedPartyProfile || !handlingFeeControlAccountId) {
      return null;
    }

    const resolvedHandlingFeeAmount = selectedPartyProfile.isIndividual
      ? Number(defaultHandlingFeesAmount ?? 0)
      : Number(selectedPartyProfile.defaultHandlingCharges ?? 0);

    if (
      !Number.isFinite(resolvedHandlingFeeAmount) ||
      resolvedHandlingFeeAmount <= 0
    ) {
      return null;
    }

    return {
      key: `${selectedPartyProfile.id}:${handlingFeeControlAccountId}:${resolvedHandlingFeeAmount.toFixed(2)}`,
      accountId: handlingFeeControlAccountId,
      accountName: '',
      amount: formatPurchaseDecimal(resolvedHandlingFeeAmount),
    };
  }, [
    defaultHandlingFeesAmount,
    handlingFeeControlAccountId,
    selectedPartyProfile,
  ]);

  useEffect(() => {
    if (!isPurchaseTransaction) {
      onPurchaseRuleBlockChange(false);
      onPurchaseRuleMetaChange({
        allowed: true,
        requiresCdf: false,
        blockingReason: null,
        blockingReasons: [],
        cdfThresholdAmount: '',
        referenceCurrencyCode: '',
      });
      return;
    }

    // Keep the last known rule/CDF state while preview is paused (passenger modal)
    // or still settling. Do not treat a missing preview as requiresCdf=false.
    if (!resolvedPurchaseRulePreview) {
      return;
    }

    onPurchaseRuleBlockChange(!resolvedPurchaseRulePreview.allowed);
    onPurchaseRuleMetaChange({
      allowed: Boolean(resolvedPurchaseRulePreview.allowed),
      requiresCdf: Boolean(resolvedPurchaseRulePreview.requiresCdf),
      blockingReason: resolvedPurchaseRulePreview.blockingReason ?? null,
      blockingReasons:
        resolvedPurchaseRulePreview.blockingReasons ??
        (resolvedPurchaseRulePreview.blockingReason
          ? [resolvedPurchaseRulePreview.blockingReason]
          : []),
      cdfThresholdAmount: resolvedPurchaseRulePreview.cdfThresholdAmount ?? '',
      referenceCurrencyCode:
        resolvedPurchaseRulePreview.referenceCurrencyCode ?? '',
    });
  }, [
    isPurchaseTransaction,
    onPurchaseRuleBlockChange,
    onPurchaseRuleMetaChange,
    resolvedPurchaseRulePreview,
  ]);

  const taxPreviewRequest = useMemo(
    () => ({
      transactionType,
      branchId: resolvedBranchId,
      partyProfileId: String(partyProfileId || ''),
      partyProfileApplyTax: Boolean(partyProfileApplyTax),
      taxRatePercent: gstRatePercent,
      branchStateName: branchProfile?.gstState ?? '',
      partyStateName:
        selectedPartyProfile?.gstStateName ??
        selectedPartyProfile?.stateName ??
        '',
      items: (transactions ?? []).map(transaction => ({
        quantity: buildPreviewNumericValue(transaction.quantity),
        rate: buildPreviewNumericValue(transaction.rate),
        per: buildPreviewNumericValue(transaction.per),
        finalAmount: buildPreviewNumericValue(transaction.finalAmount),
      })),
      additionalCharges: (additionalCharges ?? []).map(charge => ({
        amount: buildPreviewNumericValue(charge.amount),
        applyTax: Boolean(partyProfileApplyTax),
      })),
    }),
    [
      additionalCharges,
      branchProfile?.gstState,
      gstRatePercent,
      partyProfileApplyTax,
      partyProfileId,
      resolvedBranchId,
      selectedPartyProfile?.gstStateName,
      selectedPartyProfile?.stateName,
      transactionType,
      transactions,
    ]
  );
  const {
    data: taxPreview,
    isLoading: isTaxPreviewLoading,
    isRefreshing: isTaxPreviewRefreshing,
  } = useTransactionTaxPreview(taxPreviewRequest, canPreviewTax);
  const resolvedTaxSummary =
    useMemo<ITransactionTaxPreviewResponse | null>(() => {
      if (taxPreview) {
        return taxPreview;
      }

      if (!savedTransaction) {
        return null;
      }

      const savedBranchStateName =
        String(
          savedTransaction.branchSnapshot?.state?.name ??
            savedTransaction.branchSnapshot?.gstState ??
            ''
        ).trim() || null;
      const savedPartyStateName =
        String(
          savedTransaction.partyProfileSnapshot?.stateName ??
            savedTransaction.partyProfileSnapshot?.gstStateName ??
            savedTransaction.partyProfileSnapshot?.state ??
            savedTransaction.partyProfileSnapshot?.gstState ??
            ''
        ).trim() || null;

      return {
        taxRatePercent: savedTransaction.taxRatePercent ?? '0.00',
        taxableAmount: savedTransaction.taxableAmount ?? '0.00',
        itemBaseAmount: savedTransaction.itemBaseAmount ?? '0.00',
        itemTaxableAmount: savedTransaction.itemTaxableAmount ?? '0.00',
        itemTaxAmount: savedTransaction.itemTaxAmount ?? '0.00',
        itemIgstAmount:
          savedTransaction.splitMode === 'IGST'
            ? (savedTransaction.itemTaxAmount ?? '0.00')
            : '0.00',
        itemCgstAmount:
          savedTransaction.splitMode === 'CGST_SGST'
            ? (savedTransaction.itemTaxAmount ?? '0.00')
            : '0.00',
        itemSgstAmount: '0.00',
        itemIgstRatePercent:
          savedTransaction.splitMode === 'IGST'
            ? (savedTransaction.taxRatePercent ?? '0.00')
            : '0.00',
        itemCgstRatePercent:
          savedTransaction.splitMode === 'CGST_SGST'
            ? (savedTransaction.taxRatePercent ?? '0.00')
            : '0.00',
        itemSgstRatePercent:
          savedTransaction.splitMode === 'CGST_SGST'
            ? (savedTransaction.taxRatePercent ?? '0.00')
            : '0.00',
        additionalChargeBaseAmount:
          savedTransaction.additionalChargeBaseAmount ?? '0.00',
        additionalChargeTaxAmount:
          savedTransaction.additionalChargeTaxAmount ?? '0.00',
        totalTaxAmount:
          Number(savedTransaction.itemTaxAmount ?? 0) +
            Number(savedTransaction.additionalChargeTaxAmount ?? 0) >
          0
            ? String(
                Number(savedTransaction.itemTaxAmount ?? 0) +
                  Number(savedTransaction.additionalChargeTaxAmount ?? 0)
              )
            : '0.00',
        finalAmount:
          savedTransaction.preTcsFinalAmount ??
          savedTransaction.finalAmount ??
          '0.00',
        igstAmount: savedTransaction.igstAmount ?? '0.00',
        cgstAmount: savedTransaction.cgstAmount ?? '0.00',
        sgstAmount: savedTransaction.sgstAmount ?? '0.00',
        splitMode: savedTransaction.splitMode ?? null,
        branchStateName: savedBranchStateName,
        partyStateName: savedPartyStateName,
        itemRows: (savedTransaction.items ?? []).map(item => ({
          lineNo: item.lineNo,
          taxableAmount: item.taxableAmount ?? '0.00',
          taxRatePercent: item.taxRatePercent ?? '0.00',
          gstAmount: item.gstAmount ?? '0.00',
          igstRatePercent: item.igstRatePercent ?? '0.00',
          cgstRatePercent: item.cgstRatePercent ?? '0.00',
          sgstRatePercent: item.sgstRatePercent ?? '0.00',
          igstAmount: item.igstAmount ?? '0.00',
          cgstAmount: item.cgstAmount ?? '0.00',
          sgstAmount: item.sgstAmount ?? '0.00',
          splitMode: item.splitMode ?? null,
        })),
        additionalChargeRows: (savedTransaction.additionalCharges ?? []).map(
          charge => ({
            lineNo: charge.lineNo,
            amount: charge.amount ?? '0.00',
            taxRatePercent: charge.taxRatePercent ?? charge.gstRate ?? '0.00',
            gstRatePercent: charge.taxRatePercent ?? charge.gstRate ?? '0.00',
            gstAmount: charge.gstAmount ?? '0.00',
            igstAmount: charge.igstAmount ?? '0.00',
            cgstAmount: charge.cgstAmount ?? '0.00',
            sgstAmount: charge.sgstAmount ?? '0.00',
            igstRatePercent: charge.igstRatePercent ?? '0.00',
            cgstRatePercent: charge.cgstRatePercent ?? '0.00',
            sgstRatePercent: charge.sgstRatePercent ?? '0.00',
            splitMode: charge.splitMode ?? null,
            totalAmount:
              transactionType === TransactionTypeEnum.PURCHASE
                ? String(
                    -(
                      Math.abs(Number(charge.amount ?? 0)) +
                      Math.abs(Number(charge.gstAmount ?? 0))
                    )
                  )
                : String(
                    Number(charge.amount ?? 0) + Number(charge.gstAmount ?? 0)
                  ),
          })
        ),
      };
    }, [savedTransaction, taxPreview, transactionType]);
  const formatPurchaseSummaryAmount = (value?: string | number | null) => {
    const formattedValue = formatPurchaseDecimal(value);
    if (!formattedValue) {
      return formattedValue;
    }

    return transactionType === TransactionTypeEnum.PURCHASE
      ? `-${formattedValue.replace(/^-/, '')}`
      : formattedValue;
  };
  const tcsPreviewRequest = useMemo(() => {
    if (
      transactionType !== TransactionTypeEnum.SALE ||
      !purchasePageType ||
      !resolvedTaxSummary ||
      !purposeId ||
      !passengerInfoCaptured
    ) {
      return null;
    }

    return {
      transactionType,
      purposeId,
      slug: purchasePageType,
      preTcsFinalAmount: resolvedTaxSummary.finalAmount,
      itemBaseAmount: resolvedTaxSummary.itemBaseAmount,
      itemTaxAmount: resolvedTaxSummary.itemTaxAmount,
      additionalChargeBaseAmount: resolvedTaxSummary.additionalChargeBaseAmount,
      additionalChargeTaxAmount: resolvedTaxSummary.additionalChargeTaxAmount,
      loanAmount: loanAmount || null,
      declaredAmount: declaredAmount || null,
      itrFiled: Boolean(itrFiled),
      tcsDeclarationAccepted: Boolean(tcsDeclarationAccepted),
      isProprietorship: Boolean(isProprietorship),
    };
  }, [
    declaredAmount,
    isProprietorship,
    itrFiled,
    loanAmount,
    passengerInfoCaptured,
    purchasePageType,
    purposeId,
    resolvedTaxSummary,
    tcsDeclarationAccepted,
    transactionType,
  ]);
  const canPreviewTcs = Boolean(tcsPreviewRequest);
  const {
    data: tcsPreview,
    isLoading: isTcsPreviewLoading,
    isRefreshing: isTcsPreviewRefreshing,
  } = useTransactionTcsPreview(tcsPreviewRequest, canPreviewTcs);
  const resolvedTcsSummary =
    useMemo<ITransactionTcsPreviewResponse | null>(() => {
      if (tcsPreview) {
        return tcsPreview;
      }

      if (savedTransaction?.tcsAmount === undefined && !savedTransaction?.id) {
        return null;
      }

      const breakdowns = (savedTransaction?.tcsBreakdowns ?? []).map(
        breakdown => ({
          lineNo: breakdown.lineNo,
          purposeId: breakdown.purposeId,
          purposeSlabId: breakdown.purposeSlabId,
          baseAmount: breakdown.baseAmount ?? '0.00',
          ratePercent: breakdown.ratePercent ?? '0.00',
          rateType: breakdown.rateType ?? 'PERCENT',
          tcsAmount: breakdown.tcsAmount ?? '0.00',
        })
      );

      return {
        transactionType: savedTransaction?.transactionType ?? transactionType,
        purposeId: savedTransaction?.purposeId ?? null,
        preTcsFinalAmount: savedTransaction?.preTcsFinalAmount ?? '0.00',
        effectiveAmount:
          String(
            Number(savedTransaction?.preTcsFinalAmount ?? 0) +
              Number(savedTransaction?.declaredAmount ?? 0)
          ) || '0.00',
        threshold: '0.00',
        effectiveThreshold: '0.00',
        loanAmount: savedTransaction?.loanAmount ?? '0.00',
        declaredAmount: savedTransaction?.declaredAmount ?? '0.00',
        taxableAmount: savedTransaction?.taxableAmount ?? '0.00',
        tcsRatePercent: savedTransaction?.tcsRatePercent ?? '0.00',
        tcsRateType: savedTransaction?.tcsRateType ?? null,
        tcsAmount: savedTransaction?.tcsAmount ?? '0.00',
        finalAmount: savedTransaction?.finalAmount ?? '0.00',
        tcsDeclarationAccepted: Boolean(
          savedTransaction?.tcsDeclarationAccepted
        ),
        itrFiled: Boolean(savedTransaction?.itrFiled),
        isProprietorship: Boolean(savedTransaction?.isProprietorship),
        breakdowns,
      };
    }, [savedTransaction, tcsPreview, transactionType]);
  useEffect(() => {
    if (!tcsPreview) {
      return;
    }

    form.setValue('preTcsFinalAmount', tcsPreview.preTcsFinalAmount, {
      shouldDirty: false,
      shouldTouch: false,
      shouldValidate: false,
    });
    form.setValue('tcsRatePercent', tcsPreview.tcsRatePercent, {
      shouldDirty: false,
      shouldTouch: false,
      shouldValidate: false,
    });
    form.setValue('tcsRateType', tcsPreview.tcsRateType ?? '', {
      shouldDirty: false,
      shouldTouch: false,
      shouldValidate: false,
    });
    form.setValue('tcsAmount', tcsPreview.tcsAmount, {
      shouldDirty: false,
      shouldTouch: false,
      shouldValidate: false,
    });
  }, [form, tcsPreview]);
  const totalPayableAmount = useMemo(
    () =>
      transactionType === TransactionTypeEnum.SALE
        ? (resolvedTcsSummary?.finalAmount ??
          resolvedTaxSummary?.finalAmount ??
          '0.00')
        : (resolvedTaxSummary?.finalAmount ?? '0.00'),
    [
      resolvedTaxSummary?.finalAmount,
      resolvedTcsSummary?.finalAmount,
      transactionType,
    ]
  );
  const currentOutstandingPreview = useMemo(() => {
    const totalPaid = (paymentDetails ?? []).reduce(
      (sum, row) => sum + Number(row?.amount ?? 0),
      0
    );

    return Math.max(0, Number(totalPayableAmount || 0) - totalPaid);
  }, [paymentDetails, totalPayableAmount]);
  const creditPreviewRequest = useMemo<ICreditPreviewRequest | null>(() => {
    if (
      !partyProfileId ||
      !transactionType ||
      !transactionDate ||
      !Number(totalPayableAmount)
    ) {
      return null;
    }

    const resolvedPassengerId = String(passengerId ?? '').trim() || null;
    const resolvedPanNumber = String(panNumber ?? '')
      .trim()
      .toUpperCase();
    const hasValidPan = isCompleteValidPanNumber(resolvedPanNumber);

    return {
      partyProfileId: String(partyProfileId),
      transactionType,
      transactionDate: String(transactionDate),
      payableAmount: Number(totalPayableAmount),
      payments: (paymentDetails ?? []).map(row => ({
        amount: row?.amount ?? null,
      })),
      passengerId: resolvedPassengerId,
      panNumber: resolvedPassengerId
        ? null
        : hasValidPan
          ? resolvedPanNumber
          : null,
    };
  }, [
    panNumber,
    partyProfileId,
    passengerId,
    paymentDetails,
    totalPayableAmount,
    transactionDate,
    transactionType,
  ]);
  const canPreviewCredit = Boolean(
    creditPreviewRequest &&
      currentOutstandingPreview > 0 &&
      !savedTransaction?.id
  );
  const {
    data: creditPreview,
    isLoading: isCreditPreviewLoading,
    isRefreshing: isCreditPreviewRefreshing,
  } = useCreditPreview(creditPreviewRequest, canPreviewCredit);
  const resolvedCreditPreview = useMemo<ICreditPreviewResponse | null>(
    () => creditPreview ?? null,
    [creditPreview]
  );
  const isTransactionPreviewLoading =
    (canPreviewPurchaseRule && isPurchaseRulePreviewRefreshing) ||
    (canPreviewTax && isTaxPreviewRefreshing) ||
    (canPreviewTcs && isTcsPreviewRefreshing) ||
    (canPreviewCredit && isCreditPreviewRefreshing);

  useLayoutEffect(() => {
    onTransactionPreviewLoadingChange(isTransactionPreviewLoading);

    return () => {
      onTransactionPreviewLoadingChange(false);
    };
  }, [isTransactionPreviewLoading, onTransactionPreviewLoadingChange]);

  useEffect(() => {
    if (!canPreviewCredit) {
      onCreditBlockChange(false);
      return;
    }

    onCreditBlockChange(
      Boolean(resolvedCreditPreview && !resolvedCreditPreview.allowed)
    );
  }, [
    canPreviewCredit,
    onCreditBlockChange,
    resolvedCreditPreview,
  ]);
  const getDocumentLabel = (document: IPurchaseTransactionDocument) => {
    const snapshot = document.documentProfileSnapshot as
      | { label?: unknown; name?: unknown }
      | null
      | undefined;

    return (
      String(snapshot?.label ?? snapshot?.name ?? '') ||
      document.fileName ||
      document.originalFileName ||
      'Document'
    );
  };
  const getDocumentDownloadUrl = (document: IPurchaseTransactionDocument) => {
    if (!savedTransaction?.id) {
      return document.storageUrl ?? undefined;
    }

    return transactionsApi.getTransactionDocumentDownloadUrl(
      savedTransaction.id,
      document.id
    );
  };

  const pageTitle = useMemo(
    () => getPurchasePageTitle(purchasePageType),
    [purchasePageType]
  );
  const hasPrintedHistory = Boolean(
    savedTransaction?.logs?.some(
      log => log.action === TransactionLogActionEnum.PRINT
    )
  );
  const displayReferenceNumber =
    savedTransaction?.number ?? nextTransactionNumber?.nextNumber ?? '';
  const canPrint = Boolean(savedTransaction?.id && savedTransaction?.number);

  useEffect(() => {
    if (!branchProfile) {
      return;
    }

    form.setValue(
      'branchSnapshot',
      {
        id: branchProfile.id,
        code: branchProfile.code,
        name: branchProfile.name,
        label: `${branchProfile.code} - ${branchProfile.name}`,
      },
      {
        shouldDirty: true,
        shouldTouch: true,
        shouldValidate: false,
      }
    );
  }, [branchProfile, form]);

  useEffect(() => {
    if (!taxPreview) {
      return;
    }

    const additionalChargeRows = Array.isArray(taxPreview.additionalChargeRows)
      ? taxPreview.additionalChargeRows
      : [];

    for (const row of additionalChargeRows) {
      const rowIndex = row.lineNo - 1;
      if (rowIndex < 0) {
        continue;
      }

      const resolvedTaxRate = row.taxRatePercent ?? row.gstRatePercent ?? '0';

      form.setValue(`additionalCharges.${rowIndex}.gstRate`, resolvedTaxRate, {
        shouldDirty: false,
        shouldTouch: false,
        shouldValidate: false,
      });
      form.setValue(`additionalCharges.${rowIndex}.gstAmount`, row.gstAmount, {
        shouldDirty: false,
        shouldTouch: false,
        shouldValidate: false,
      });
      form.setValue(
        `additionalCharges.${rowIndex}.totalAmount`,
        row.totalAmount,
        {
          shouldDirty: false,
          shouldTouch: false,
          shouldValidate: false,
        }
      );
    }
  }, [form, taxPreview]);

  const handleOpenCurrencyPicker = useCallback(
    (rowIndex: number, allowedCurrencyIds: string[]) => {
      setCurrencyPickerState({ rowIndex, allowedCurrencyIds });
    },
    []
  );

  const handleCurrencySelect = (
    currencies: Array<{
      id: string;
      currencyCode: string;
      currencyName: string;
    }>
  ) => {
    const selectedCurrency = currencies[0];
    if (
      selectedCurrency === undefined ||
      currencyPickerState === null
    ) {
      return;
    }

    const rowIndex = currencyPickerState.rowIndex;
    form.setValue(`transactions.${rowIndex}.currencyId`, selectedCurrency.id, {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: true,
    });
    form.setValue(
      `transactions.${rowIndex}.currencyCode`,
      selectedCurrency.currencyCode,
      {
        shouldDirty: true,
        shouldTouch: true,
        shouldValidate: false,
      }
    );
    form.setValue(
      `transactions.${rowIndex}.currencyName`,
      selectedCurrency.currencyName,
      {
        shouldDirty: true,
        shouldTouch: true,
        shouldValidate: false,
      }
    );
    setCurrencyPickerState(null);
  };

  const getDocumentFile = (
    document: IPurchaseTransactionDocument
  ): IDocumentProfileFile => ({
    fileName: getDocumentLabel(document),
    mimeType: document.mimeType || 'application/octet-stream',
    sizeBytes: Number(document.fileSize || 0) || 0,
    createdAt: document.createdAt,
    updatedAt: document.updatedAt,
  });

  const handlePrintCopy = async () => {
    if (!savedTransaction?.id || !savedTransaction?.number) {
      toast.error('Save the transaction before printing.');
      return;
    }

    if (isPrinting) {
      return;
    }

    try {
      setIsPrinting(true);
      const copyType =
        !hasPrintedOnce && !hasPrintedHistory
          ? 'CUSTOMER_COPY'
          : 'DUPLICATE_COPY';
      const formValues = form.getValues();
      const html = buildPurchasePrintHtml({
        copyType,
        transactionNumber: savedTransaction.number,
        transactionDate:
          formValues.transactionDate || savedTransaction.transactionDate || '',
        company: toPrintCompany(savedTransaction.companySnapshot),
        branch: toPrintBranch(savedTransaction.branchSnapshot),
        transaction: formValues,
        sacCode,
        taxSummary: resolvedTaxSummary,
        tcsSummary: resolvedTcsSummary,
      });

      await transactionsApi.recordPrint(savedTransaction.id, {
        copyType,
        subject: `${savedTransaction.number} - ${getPurchasePrintCopyLabel(copyType)}`,
        text: `Printed ${getPurchasePrintCopyLabel(copyType).toLowerCase()} for transaction ${savedTransaction.number}.`,
        html,
        sendEmail: false,
      });

      openPrintWindow(
        html,
        'Unable to open print window. Please allow pop-ups and try again.'
      );

      setHasPrintedOnce(true);
      toast.success(`${getPurchasePrintCopyLabel(copyType)} sent to printer`);
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Failed to print transaction copy'
      );
    } finally {
      setIsPrinting(false);
    }
  };

  return (
    <>
      <CardSection heading="Workplace">
        <p className="mb-4 text-sm text-text-secondary">
          Select the branch and counter for this transaction. Admin and HO can
          choose these before saving.
        </p>
        <PurchaseWorkplaceFields readOnly={isReadOnly} />
      </CardSection>

      {showPartyBlock ? (
      <CardSection heading={pageTitle}>
        {isCombinedPartyProfilePage ? (
          <div className="mb-4 grid gap-4 lg:grid-cols-3">
            <FormFieldSelect
              name="transactionPartyProfileType"
              label="Entity Type"
              placeholder="Select entity type"
              disabled={isReadOnly}
              loadOptions={async () => ({
                options: [
                  {
                    value: TransactionPartyProfileTypeEnum.CORPORATE,
                    label: 'Corporate',
                  },
                  {
                    value: TransactionPartyProfileTypeEnum.INDIVIDUAL,
                    label: 'Individual',
                  },
                ],
                hasMore: false,
              })}
              onValueChange={value => {
                const nextValue = Array.isArray(value)
                  ? (value[0] ?? '')
                  : (value ?? '');
                if (nextValue === transactionPartyProfileType) {
                  return;
                }

                form.setValue('partyProfileId', '', {
                  shouldDirty: true,
                  shouldTouch: true,
                  shouldValidate: true,
                });
                form.setValue('partyProfileCode', '', {
                  shouldDirty: true,
                  shouldTouch: true,
                  shouldValidate: false,
                });
                form.setValue('partyProfileName', '', {
                  shouldDirty: true,
                  shouldTouch: true,
                  shouldValidate: false,
                });
                form.setValue('partyProfileEmail', '', {
                  shouldDirty: true,
                  shouldTouch: true,
                  shouldValidate: false,
                });
                form.setValue('partyProfilePhoneNo', '', {
                  shouldDirty: true,
                  shouldTouch: true,
                  shouldValidate: false,
                });
                form.setValue('purposeId', '', {
                  shouldDirty: true,
                  shouldTouch: false,
                  shouldValidate: false,
                });
                form.clearErrors('purposeId');
              }}
            />
            <FormFieldPurposeSelect
              name="purposeId"
              label="Purpose"
              placeholder="Select purpose"
              transactionType={transactionType}
              partyProfileType={getPurchasePurposePartyProfileType(
                purchasePageType,
                resolvedTransactionPartyProfileType
              )}
              disabled={isReadOnly}
            />
            <FormFieldDatePicker
              name="transactionDate"
              label="Transaction Date"
              placeholder="Select transaction date"
              disabled={isReadOnly || !transactionDatePolicy.canPunchTransactions}
              minDate={transactionDatePolicy.minDate}
              maxDate={transactionDatePolicy.maxDate}
            />
          </div>
        ) : (
          <div className="mb-4 grid gap-4 lg:grid-cols-2">
            <FormFieldDatePicker
              name="transactionDate"
              label="Transaction Date"
              placeholder="Select transaction date"
              disabled={isReadOnly || !transactionDatePolicy.canPunchTransactions}
              minDate={transactionDatePolicy.minDate}
              maxDate={transactionDatePolicy.maxDate}
            />
          </div>
        )}

        <div className="grid gap-4 lg:grid-cols-3">
          <PurchasePartyProfileField
            partyProfileTypes={partyProfileTypes}
            purchasePageType={purchasePageType}
            branchId={resolvedBranchId}
            disabled={isReadOnly}
            showPassengerAction={isCombinedPartyProfilePage}
            viewPassengerInfo={readOnly}
            onAddPassengerInfo={() => {
              setIsPassengerAmlModalOpen(true);
            }}
          />

          <PurchaseAgentProfileField
            branchId={resolvedBranchId}
            disabled={isReadOnly}
          />

          <PurchaseReferenceNumberField
            value={displayReferenceNumber}
            placeholder="Will be generated on save or approval"
            helperText="Format: branch code + financial year + running series. The backend rechecks the latest counter on submit."
          />
        </div>
      </CardSection>
      ) : null}

      <CardSection heading="Manual Book Reference">
        <PurchaseBookReferenceField
          branchId={resolvedBranchId}
          purchasePageType={purchasePageType}
          disabled={isReadOnly}
        />
      </CardSection>

      <PurchaseTransactionTable
        branchId={resolvedBranchId}
        counterId={resolvedCounterId}
        passengerId={passengerId || ''}
        excludeTransactionId={savedTransaction?.id ?? undefined}
        pricingData={pricingData}
        onOpenCurrencyPicker={handleOpenCurrencyPicker}
        disabled={isReadOnly}
        agentCommissionRules={agentCommissionRules}
      />

      {hasTtItems ? (
        <CardSection heading="TT Remittance" className="space-y-3">
          <p className="text-sm text-text-secondary">
            One remittance is required for this transaction and is shared by all
            TT lines.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsTtRemittanceModalOpen(true)}
              disabled={isReadOnly}
            >
              {ttRemittanceComplete
                ? 'Edit TT Remittance'
                : 'Add TT Remittance'}
            </Button>
            <span className="text-xs text-text-tertiary">
              {ttRemittanceComplete
                ? 'Remittance details captured'
                : PURCHASE_TRANSACTION_TEXT.ttRemittanceRequired}
            </span>
          </div>
        </CardSection>
      ) : null}

      <TransactionAdditionalChargesFieldArray
        name="additionalCharges"
        applyTax={Boolean(partyProfileApplyTax)}
        accountQuery={additionalChargeAccountQuery}
        disabled={isReadOnly}
        transactionType={transactionType}
        defaultAccountId={handlingFeeControlAccountId}
        lockedRow={lockedHandlingFeeRow}
        title="Additional Charges"
        description="Add optional charges for this transaction. The account list is filtered by ledger type and purchase/sale mode."
      />

      {canPreviewTax && isTaxPreviewLoading ? (
        <CardSection heading={PURCHASE_PREVIEW_TEXT.gstSummaryHeading}>
          <Loader variant="inline" />
        </CardSection>
      ) : resolvedTaxSummary ? (
        <CardSection heading={PURCHASE_PREVIEW_TEXT.gstSummaryHeading} className="space-y-4">
          <div className="space-y-4 rounded-xl border border-border-primary bg-surface-primary px-4 py-4 shadow-sm">
            <div className="space-y-3">
              <div className="text-sm font-semibold text-text-primary">
                Item Tax Breakdown
              </div>
              <div className="flex items-start justify-between gap-4">
                <div className="text-sm font-medium text-text-secondary">
                  Taxable amount
                </div>
                <div className="text-sm font-semibold text-text-primary text-right">
                  {formatPurchaseDecimal(resolvedTaxSummary.itemTaxableAmount)}
                </div>
              </div>
              {resolvedTaxSummary.splitMode === 'IGST' ? (
                <>
                  <div className="flex items-start justify-between gap-4">
                    <div className="text-sm font-medium text-text-secondary">
                      IGST (
                      {formatPurchaseDecimal(
                        resolvedTaxSummary.itemIgstRatePercent
                      )}
                      %)
                    </div>
                    <div className="text-sm font-semibold text-text-primary text-right">
                      {formatPurchaseDecimal(resolvedTaxSummary.itemIgstAmount)}
                    </div>
                  </div>
                </>
              ) : resolvedTaxSummary.splitMode === 'CGST_SGST' ? (
                <>
                  <div className="flex items-start justify-between gap-4">
                    <div className="text-sm font-medium text-text-secondary">
                      CGST (
                      {formatPurchaseDecimal(
                        resolvedTaxSummary.itemCgstRatePercent
                      )}
                      %)
                    </div>
                    <div className="text-sm font-semibold text-text-primary text-right">
                      {formatPurchaseDecimal(resolvedTaxSummary.itemCgstAmount)}
                    </div>
                  </div>
                  <div className="flex items-start justify-between gap-4">
                    <div className="text-sm font-medium text-text-secondary">
                      SGST (
                      {formatPurchaseDecimal(
                        resolvedTaxSummary.itemSgstRatePercent
                      )}
                      %)
                    </div>
                    <div className="text-sm font-semibold text-text-primary text-right">
                      {formatPurchaseDecimal(resolvedTaxSummary.itemSgstAmount)}
                    </div>
                  </div>
                </>
              ) : null}
              <div className="flex items-start justify-between gap-4">
                <div className="text-sm font-medium text-text-secondary">
                  Final item tax amount
                </div>
                <div className="text-sm font-semibold text-text-primary text-right">
                  {formatPurchaseSummaryAmount(
                    resolvedTaxSummary.itemTaxAmount
                  )}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-sm font-semibold text-text-primary">
                Additional Charges
              </div>
              {resolvedTaxSummary.additionalChargeRows.length > 0 ? (
                resolvedTaxSummary.additionalChargeRows.map((row, index) => (
                  <div
                    key={`${row.lineNo}-${index}`}
                    className="rounded-lg border border-border-secondary bg-surface-secondary/30 px-4 py-3"
                  >
                    <div className="mb-3 text-sm font-semibold text-text-primary">
                      Additional Charge {index + 1}
                    </div>
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-4">
                        <div className="text-sm font-medium text-text-secondary">
                          Taxable amount
                        </div>
                        <div className="text-sm font-semibold text-text-primary text-right">
                          {formatPurchaseDecimal(row.amount)}
                        </div>
                      </div>
                      {row.splitMode === 'IGST' ? (
                        <div className="flex items-start justify-between gap-4">
                          <div className="text-sm font-medium text-text-secondary">
                            IGST ({formatPurchaseDecimal(row.igstRatePercent)}%)
                          </div>
                          <div className="text-sm font-semibold text-text-primary text-right">
                            {formatPurchaseDecimal(row.igstAmount)}
                          </div>
                        </div>
                      ) : row.splitMode === 'CGST_SGST' ? (
                        <>
                          <div className="flex items-start justify-between gap-4">
                            <div className="text-sm font-medium text-text-secondary">
                              CGST ({formatPurchaseDecimal(row.cgstRatePercent)}
                              %)
                            </div>
                            <div className="text-sm font-semibold text-text-primary text-right">
                              {formatPurchaseDecimal(row.cgstAmount)}
                            </div>
                          </div>
                          <div className="flex items-start justify-between gap-4">
                            <div className="text-sm font-medium text-text-secondary">
                              SGST ({formatPurchaseDecimal(row.sgstRatePercent)}
                              %)
                            </div>
                            <div className="text-sm font-semibold text-text-primary text-right">
                              {formatPurchaseDecimal(row.sgstAmount)}
                            </div>
                          </div>
                        </>
                      ) : null}
                      <div className="flex items-start justify-between gap-4">
                        <div className="text-sm font-medium text-text-secondary">
                          Final charge amount
                        </div>
                        <div className="text-sm font-semibold text-text-primary text-right">
                          {formatPurchaseDecimal(row.totalAmount)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-sm text-text-secondary">
                  No additional charges added.
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-border-secondary pt-3">
              <div className="text-sm font-medium text-text-secondary">
                Final total amount
              </div>
              <div className="text-lg font-semibold text-text-primary text-right">
                {formatPurchaseDecimal(resolvedTaxSummary.finalAmount)}
              </div>
            </div>
          </div>
        </CardSection>
      ) : null}

      {transactionType === TransactionTypeEnum.SALE &&
      canPreviewTcs &&
      isTcsPreviewLoading ? (
        <CardSection heading={PURCHASE_PREVIEW_TEXT.tcsSummaryHeading}>
          <Loader variant="inline" />
        </CardSection>
      ) : transactionType === TransactionTypeEnum.SALE && resolvedTcsSummary ? (
        <CardSection heading={PURCHASE_PREVIEW_TEXT.tcsSummaryHeading} className="space-y-4">
          <div className="space-y-4 rounded-xl border border-border-primary bg-surface-primary px-4 py-4 shadow-sm">
            <div className="space-y-3">
              <div className="text-sm font-semibold text-text-primary">
                TCS Breakdown
              </div>
              <div className="flex items-start justify-between gap-4">
                <div className="text-sm font-medium text-text-secondary">
                  Pre-TCS final amount
                </div>
                <div className="text-sm font-semibold text-text-primary text-right">
                  {formatPurchaseDecimal(resolvedTcsSummary.preTcsFinalAmount)}
                </div>
              </div>
              <div className="flex items-start justify-between gap-4">
                <div className="text-sm font-medium text-text-secondary">
                  Loan amount
                </div>
                <div className="text-sm font-semibold text-text-primary text-right">
                  {formatPurchaseDecimal(resolvedTcsSummary.loanAmount)}
                </div>
              </div>
              <div className="flex items-start justify-between gap-4">
                <div className="text-sm font-medium text-text-secondary">
                  Declared amount
                </div>
                <div className="text-sm font-semibold text-text-primary text-right">
                  {formatPurchaseDecimal(resolvedTcsSummary.declaredAmount)}
                </div>
              </div>
              <div className="flex items-start justify-between gap-4">
                <div className="text-sm font-medium text-text-secondary">
                  Taxable amount
                </div>
                <div className="text-sm font-semibold text-text-primary text-right">
                  {formatPurchaseDecimal(resolvedTcsSummary.taxableAmount)}
                </div>
              </div>
              <div className="flex items-start justify-between gap-4">
                <div className="text-sm font-medium text-text-secondary">
                  TCS Rate (
                  {resolvedTcsSummary.tcsRateType === 'RUPEES'
                    ? 'Rupees'
                    : `${formatPurchaseDecimal(resolvedTcsSummary.tcsRatePercent)}%`}
                  )
                </div>
                <div className="text-sm font-semibold text-text-primary text-right">
                  {resolvedTcsSummary.tcsRateType === 'RUPEES'
                    ? formatPurchaseDecimal(resolvedTcsSummary.tcsAmount)
                    : formatPurchaseDecimal(resolvedTcsSummary.tcsRatePercent)}
                </div>
              </div>
              <div className="flex items-start justify-between gap-4">
                <div className="text-sm font-medium text-text-secondary">
                  TCS amount
                </div>
                <div className="text-sm font-semibold text-text-primary text-right">
                  {formatPurchaseDecimal(resolvedTcsSummary.tcsAmount)}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-sm font-semibold text-text-primary">
                TCS Breakdown Rows
              </div>
              {resolvedTcsSummary.breakdowns.length > 0 ? (
                resolvedTcsSummary.breakdowns.map((row, index) => (
                  <div
                    key={`${row.lineNo}-${index}`}
                    className="rounded-lg border border-border-secondary bg-surface-secondary/30 px-4 py-3"
                  >
                    <div className="mb-3 text-sm font-semibold text-text-primary">
                      TCS Row {index + 1}
                    </div>
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-4">
                        <div className="text-sm font-medium text-text-secondary">
                          Base amount
                        </div>
                        <div className="text-sm font-semibold text-text-primary text-right">
                          {formatPurchaseDecimal(row.baseAmount)}
                        </div>
                      </div>
                      <div className="flex items-start justify-between gap-4">
                        <div className="text-sm font-medium text-text-secondary">
                          Rate (
                          {row.rateType === 'RUPEES'
                            ? 'Rupees'
                            : `${formatPurchaseDecimal(row.ratePercent)}%`}
                          )
                        </div>
                        <div className="text-sm font-semibold text-text-primary text-right">
                          {row.rateType === 'RUPEES'
                            ? formatPurchaseDecimal(row.tcsAmount)
                            : formatPurchaseDecimal(row.ratePercent)}
                        </div>
                      </div>
                      <div className="flex items-start justify-between gap-4">
                        <div className="text-sm font-medium text-text-secondary">
                          TCS amount
                        </div>
                        <div className="text-sm font-semibold text-text-primary text-right">
                          {formatPurchaseDecimal(row.tcsAmount)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="text-sm text-text-secondary">
                  No TCS breakdown rows available.
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-border-secondary pt-3">
              <div className="text-sm font-medium text-text-secondary">
                Final total amount
              </div>
              <div className="text-lg font-semibold text-text-primary text-right">
                {formatPurchaseDecimal(resolvedTcsSummary.finalAmount)}
              </div>
            </div>
          </div>
        </CardSection>
      ) : null}

      <TransactionPaymentDetailsFieldArray
        name="paymentDetails"
        maxAmount={totalPayableAmount}
        syncPrimaryRowAmount={!savedTransaction}
        autoAppendDefaultRow
        accountQuery={paymentAccountQuery}
        transactionType={transactionType}
        branchId={resolvedBranchId}
        selectablePagesUserId={cashierUserId || undefined}
        allowCashPayment={allowCashPayment}
        allowedPaymentMethods={
          isPurchaseTransaction
            ? (resolvedPurchaseRulePreview?.paymentMethodsAllowed ?? undefined)
            : sellPaymentMethodsAllowed
        }
        disabled={isReadOnly}
        title="Payment Details"
        description="Store how this transaction will be settled. Payment details are optional."
      />

      {isPurchaseTransaction &&
      canPreviewPurchaseRule &&
      isPurchaseRulePreviewLoading ? (
        <CardSection heading={PURCHASE_RULE_TEXT.heading}>
          <Loader variant="inline" />
        </CardSection>
      ) : isPurchaseTransaction && resolvedPurchaseRulePreview ? (
        <PurchaseRulePreviewSection preview={resolvedPurchaseRulePreview} />
      ) : null}

      {canPreviewCredit && isCreditPreviewLoading ? (
        <CardSection heading={PURCHASE_CREDIT_TEXT.heading}>
          <Loader variant="inline" />
        </CardSection>
      ) : canPreviewCredit && resolvedCreditPreview ? (
        <PurchaseCreditPreviewSection preview={resolvedCreditPreview} />
      ) : null}

      <CardSection heading="Transaction Documents" className="space-y-4">
        <p className="text-sm text-text-secondary">
          Attach any transaction documents now.
          {requiresApproval
            ? ' They will be saved together with the draft.'
            : ' They will be saved with the transaction.'}
        </p>

        {transactionDocumentProfiles.length > 0 ? (
          <div className="grid gap-4">
            {transactionDocumentProfiles.map(profile => {
              const existingDocument = existingDocumentsByProfileId.get(
                profile.id
              );

              return (
                <DocumentRequirementCard
                  key={profile.id}
                  profile={
                    existingDocument
                      ? {
                          ...profile,
                          documentFile: getDocumentFile(existingDocument),
                        }
                      : profile
                  }
                  disabled={isReadOnly}
                  selectedFile={draftDocuments[profile.id] ?? null}
                  onSelectFile={onSelectDraftDocument}
                  onClearFile={onClearDraftDocument}
                  downloadUrl={
                    existingDocument
                      ? getDocumentDownloadUrl(existingDocument)
                      : undefined
                  }
                />
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-border-primary bg-surface-primary px-4 py-4 shadow-sm">
            <p className="text-sm text-text-secondary">
              No active transaction document profiles were found.
            </p>
          </div>
        )}
      </CardSection>

      {canPrint ? (
        <CardSection heading="Print Copy" className="space-y-4">
          <p className="text-sm text-text-secondary">
            {hasPrintedOnce || hasPrintedHistory
              ? 'Print the duplicate copy for this saved transaction.'
              : 'Print the original copy for this newly saved transaction.'}
          </p>
          <Button
            type="button"
            className="w-full sm:w-auto"
            onClick={() => void handlePrintCopy()}
            disabled={isPrinting}
          >
            {isPrinting ? 'Preparing Print...' : 'Print Copy'}
          </Button>
        </CardSection>
      ) : null}

      {isCombinedPartyProfilePage ? (
        <PassengerAmlVerificationModal
          key={`${selectedPartyProfile?.id ?? 'none'}-${resolvedPassengerEntityType ?? 'none'}-${transactionPartyProfileType || 'none'}`}
          open={isPassengerAmlModalOpen}
          onOpenChange={setIsPassengerAmlModalOpen}
          readOnly={readOnly}
          entityType={
            resolvedPassengerEntityType ||
            getPurchasePageEntityType(purchasePageType) ||
            undefined
          }
          selectedPartyProfile={
            resolvedPassengerEntityType === PassengerEntityTypeEnum.CORPORATE
              ? (selectedPartyProfile ?? null)
              : null
          }
          selectedPartyProfileLoading={
            Boolean(partyProfileId) &&
            resolvedPassengerEntityType === PassengerEntityTypeEnum.CORPORATE &&
            (isSelectedPartyProfileLoading || isSelectedPartyProfileFetching)
          }
          onVerified={() => {
            toast.success('AML verified successfully');
          }}
          showTourPassenger={transactionType === TransactionTypeEnum.SALE}
          tourPassengerCount={tourPassengers.length}
          tourPassengerSummary={formatTourPassengerTotals(tourPassengers)}
          tourPassengerDialogOpen={isTourPassengerModalOpen}
          onOpenTourPassengers={() => setIsTourPassengerModalOpen(true)}
        />
      ) : null}

      <SelectCurrencyProfiles
        open={currencyPickerState !== null}
        selectable
        multiple={false}
        title="Select Currency"
        description="Choose a single currency for the selected transaction row."
        allowedCurrencyIds={currencyPickerState?.allowedCurrencyIds}
        onContinue={handleCurrencySelect}
        onClose={() => setCurrencyPickerState(null)}
      />

      <TourPassengerModal
        open={isTourPassengerModalOpen}
        rows={tourPassengers}
        readOnly={isReadOnly}
        onOpenChange={setIsTourPassengerModalOpen}
        onSave={rows => {
          form.setValue('tourPassengers', rows, {
            shouldDirty: true,
            shouldValidate: false,
          });
          const currentRows = form.getValues('transactions') ?? [];
          const existingCodes = new Set(
            currentRows
              .map(row => row.currencyCode.trim().toUpperCase())
              .filter(Boolean)
          );
          const missingCodes = [
            ...new Set(
              rows
                .map(row => row.fcnCode.trim().toUpperCase())
                .filter(code => code && !existingCodes.has(code))
            ),
          ];
          const additions = missingCodes.flatMap(code => {
            const currency = pricingData.currencies.find(
              item => item.currencyCode.trim().toUpperCase() === code
            );
            if (!currency) {
              return [];
            }
            return [
              {
                ...createEmptyPurchaseTransactionRow(),
                currencyId: currency.id,
                currencyCode: currency.currencyCode,
                currencyName: currency.currencyName,
              },
            ];
          });
          const unknownCodes = missingCodes.filter(
            code =>
              !pricingData.currencies.some(
                item => item.currencyCode.trim().toUpperCase() === code
              )
          );
          if (unknownCodes.length) {
            toast.error(
              `${TOUR_PASSENGER_TEXT.currencyMissing}: ${unknownCodes.join(', ')}`
            );
          }
          if (!additions.length) {
            return;
          }
          const blankOnly =
            currentRows.length === 1 &&
            !currentRows[0]?.currencyId &&
            !currentRows[0]?.productId &&
            !String(currentRows[0]?.quantity ?? '').trim();
          form.setValue(
            'transactions',
            blankOnly ? additions : [...currentRows, ...additions],
            { shouldDirty: true, shouldValidate: false }
          );
        }}
      />

      <TtRemittanceModal
        open={isTtRemittanceModalOpen}
        initialValues={ttRemittance}
        readOnly={isReadOnly}
        onOpenChange={setIsTtRemittanceModalOpen}
        onConfirm={values => {
          form.setValue('ttRemittance', values, {
            shouldDirty: true,
            shouldValidate: true,
          });
        }}
      />
    </>
  );
};

export const PurchaseForm = ({
  purchasePageType,
  defaultValues,
  pricingData,
  partyProfileTypes,
  requiresApproval,
  allowNullManualBook = false,
  handlingFeeControlAccountId,
  defaultHandlingFeesAmount,
  branchId = '',
  branchCode = '',
  sacCode = '',
  savedTransaction = null,
  gstRatePercent,
  isFreshlyCreated = false,
  readOnly = false,
  isSubmitting = false,
  existingDocuments = [],
  onSubmit,
  onCancel,
  submitLabel = 'Save Draft',
}: PurchaseFormProps) => {
  const { user, activeBranchId, policyContext } = useAuth();
  const canSelectWorkplace = Boolean(
    user?.isAdmin || user?.isHo || user?.isHoStaff
  );
  const [selectedBranchId, setSelectedBranchId] = useState(
    () => String(defaultValues.branchId ?? '').trim()
  );
  const [draftDocuments, setDraftDocuments] = useState<
    Record<string, File | null>
  >({});
  const [isPurchaseRuleBlocked, setIsPurchaseRuleBlocked] = useState(false);
  const [isCreditBlocked, setIsCreditBlocked] = useState(false);
  const [isTransactionPreviewLoading, setIsTransactionPreviewLoading] =
    useState(false);
  const [purchaseRuleMeta, setPurchaseRuleMeta] = useState({
    allowed: true,
    requiresCdf: false,
    blockingReason: null as string | null,
    blockingReasons: [] as string[],
    cdfThresholdAmount: '',
    referenceCurrencyCode: '',
  });
  const [isCdfModalOpen, setIsCdfModalOpen] = useState(false);
  const [cdfDeclarationValues, setCdfDeclarationValues] =
    useState<IPurchaseCdfDeclarationValues | null>(null);
  const selectedBranchPolicy = useQuery({
    queryKey: ['purchase', 'transaction-date-policy', selectedBranchId],
    queryFn: () => transactionPoliciesApi.getPolicyContext(selectedBranchId),
    enabled: canSelectWorkplace && Boolean(selectedBranchId),
  });
  const selectedPolicyContext = canSelectWorkplace
    ? (selectedBranchPolicy.data ??
      (selectedBranchId === activeBranchId ? policyContext : null))
    : policyContext;
  const transactionDatePolicy = useMemo(
    () => getTransactionDatePolicy(selectedPolicyContext),
    [selectedPolicyContext]
  );
  const isBranchPolicyLoading =
    canSelectWorkplace &&
    Boolean(selectedBranchId) &&
    (selectedBranchPolicy.isPending || selectedBranchPolicy.isFetching);
  const isTransactionDateBlocked =
    (canSelectWorkplace && !selectedBranchId) ||
    isBranchPolicyLoading ||
    !transactionDatePolicy.canPunchTransactions;

  const requiresCdfDeclaration = Boolean(purchaseRuleMeta.requiresCdf);
  const hasCdfDeclaration = Boolean(cdfDeclarationValues);
  const [previousRequiresCdfDeclaration, setPreviousRequiresCdfDeclaration] =
    useState(requiresCdfDeclaration);

  if (requiresCdfDeclaration !== previousRequiresCdfDeclaration) {
    setPreviousRequiresCdfDeclaration(requiresCdfDeclaration);
    if (!requiresCdfDeclaration) {
      setCdfDeclarationValues(null);
      setIsCdfModalOpen(false);
    }
  }

  const handleSelectDraftDocument = async (
    documentProfileId: string,
    file: File
  ) => {
    setDraftDocuments(prev => ({
      ...prev,
      [documentProfileId]: file,
    }));
  };

  const handleClearDraftDocument = async (documentProfileId: string) => {
    setDraftDocuments(prev => {
      const next = { ...prev };
      delete next[documentProfileId];
      return next;
    });
  };

  const draftDocumentAttachments = useMemo<IPurchaseDraftDocumentAttachment[]>(
    () =>
      Object.entries(draftDocuments).flatMap(([documentProfileId, file]) => {
        if (!file) {
          return [];
        }

        return [{ documentProfileId, file }];
      }),
    [draftDocuments]
  );

  const previewWaitersRef = useRef<Array<() => void>>([]);
  const latestSubmitGuardRef = useRef({
    isTransactionPreviewLoading,
    isPurchaseRuleBlocked,
    isCreditBlocked,
    requiresCdfDeclaration,
    hasCdfDeclaration,
    purchaseRuleMeta,
  });

  useEffect(() => {
    latestSubmitGuardRef.current = {
      isTransactionPreviewLoading,
      isPurchaseRuleBlocked,
      isCreditBlocked,
      requiresCdfDeclaration,
      hasCdfDeclaration,
      purchaseRuleMeta,
    };

    if (!isTransactionPreviewLoading && previewWaitersRef.current.length > 0) {
      const waiters = previewWaitersRef.current.splice(0);
      waiters.forEach(resolve => resolve());
    }
  }, [
    hasCdfDeclaration,
    isCreditBlocked,
    isPurchaseRuleBlocked,
    isTransactionPreviewLoading,
    purchaseRuleMeta,
    requiresCdfDeclaration,
  ]);

  const waitForTransactionPreviews = () =>
    new Promise<void>(resolve => {
      if (!latestSubmitGuardRef.current.isTransactionPreviewLoading) {
        resolve();
        return;
      }
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        resolve();
      };
      const timeoutId = setTimeout(done, 15000);
      previewWaitersRef.current.push(done);
    });

  const handleFormSubmit = async (values: IPurchaseFormValues) => {
    if (latestSubmitGuardRef.current.isTransactionPreviewLoading) {
      await waitForTransactionPreviews();
    }

    const guard = latestSubmitGuardRef.current;
    if (guard.isPurchaseRuleBlocked) {
      const blockingMessage =
        guard.purchaseRuleMeta.blockingReasons[0] ||
        guard.purchaseRuleMeta.blockingReason ||
        PURCHASE_RULE_TEXT.failedFallback;
      toast.error(blockingMessage);
      return;
    }

    if (guard.isCreditBlocked) {
      toast.error(PURCHASE_CREDIT_TEXT.failedFallback);
      return;
    }

    if (guard.requiresCdfDeclaration && !guard.hasCdfDeclaration) {
      toast.error(
        PURCHASE_RULE_TEXT.cdfRequired(
          guard.purchaseRuleMeta.cdfThresholdAmount,
          guard.purchaseRuleMeta.referenceCurrencyCode
        )
      );
      return;
    }

    const mergedValues = cdfDeclarationValues
      ? {
          ...values,
          ...cdfDeclarationValues,
        }
      : values;
    const tourPassengerError = getTourPassengerQuantityError(mergedValues);
    if (tourPassengerError) {
      toast.error(tourPassengerError);
      return;
    }

    await onSubmit(mergedValues, draftDocumentAttachments);
  };

  const handleConfirmCdfDeclaration = (
    values: IPurchaseCdfDeclarationValues
  ) => {
    setCdfDeclarationValues(values);
    setIsCdfModalOpen(false);
  };

  const handleCdfModalOpenChange = (open: boolean) => {
    setIsCdfModalOpen(open);
  };

  const submitMessage = useMemo(() => {
    const messages: string[] = [];

    if (
      selectedBranchId &&
      !isBranchPolicyLoading &&
      !transactionDatePolicy.canPunchTransactions
    ) {
      messages.push(
        transactionDatePolicy.helperText ||
          PURCHASE_RULE_TEXT.cannotPunchTransactions
      );
    }

    if (isTransactionPreviewLoading) {
      messages.push(PURCHASE_PREVIEW_TEXT.submitBlockedWhileLoading);
    }

    if (isPurchaseRuleBlocked) {
      const blockingMessages =
        purchaseRuleMeta.blockingReasons.length > 0
          ? purchaseRuleMeta.blockingReasons
          : [
              purchaseRuleMeta.blockingReason ||
                PURCHASE_RULE_TEXT.failedFallback,
            ];
      messages.push(...blockingMessages);
    } else if (requiresCdfDeclaration && !hasCdfDeclaration) {
      messages.push(
        PURCHASE_RULE_TEXT.cdfRequired(
          purchaseRuleMeta.cdfThresholdAmount,
          purchaseRuleMeta.referenceCurrencyCode
        )
      );
    }

    if (isCreditBlocked) {
      messages.push(PURCHASE_CREDIT_TEXT.failedFallback);
    }

    return messages.join(' ');
  }, [
    hasCdfDeclaration,
    isBranchPolicyLoading,
    isCreditBlocked,
    isPurchaseRuleBlocked,
    isTransactionPreviewLoading,
    purchaseRuleMeta.blockingReason,
    purchaseRuleMeta.blockingReasons,
    purchaseRuleMeta.cdfThresholdAmount,
    purchaseRuleMeta.referenceCurrencyCode,
    requiresCdfDeclaration,
    selectedBranchId,
    transactionDatePolicy.canPunchTransactions,
    transactionDatePolicy.helperText,
  ]);

  const cdfFooterAction =
    !readOnly && requiresCdfDeclaration ? (
      <Button
        type="button"
        variant="outline"
        onClick={() => setIsCdfModalOpen(true)}
        className="rounded-xl! px-4 py-2"
      >
        {hasCdfDeclaration
          ? PURCHASE_RULE_TEXT.cdfDeclarationEditButton
          : PURCHASE_RULE_TEXT.cdfDeclarationButton}
      </Button>
    ) : null;

  return (
    <Form<IPurchaseFormValues>
      id="purchase-form"
      onSubmit={handleFormSubmit}
      onError={errors => {
        console.warn('[PurchaseForm] submit validation failed', errors);
        const firstError = getFirstFormError(errors);
        toast.error(
          firstError?.message ||
            'Please fill in all required details before saving.'
        );
      }}
      resolver={
        yupResolver(
          createPurchaseFormSchema(defaultValues.transactionType, {
            allowNullManualBook,
          })
        ) as unknown as Resolver<IPurchaseFormValues>
      }
      defaultValues={defaultValues}
      mode="onBlur"
      className="space-y-6"
      footer={{
        submitLabel,
        backLabel: 'Back',
        onBackClick: onCancel,
        onCancel,
        showSubmit: !readOnly,
        preSubmitActions: cdfFooterAction,
        isSubmitDisabled:
          isPurchaseRuleBlocked ||
          isCreditBlocked ||
          isTransactionDateBlocked ||
          (requiresCdfDeclaration && !hasCdfDeclaration),
        submitMessage: submitMessage || undefined,
      }}
    >
      <PurchaseFormBody
        purchasePageType={purchasePageType}
        pricingData={pricingData}
        partyProfileTypes={partyProfileTypes}
        requiresApproval={requiresApproval}
        handlingFeeControlAccountId={handlingFeeControlAccountId}
        defaultHandlingFeesAmount={defaultHandlingFeesAmount}
        branchId={branchId}
        branchCode={branchCode}
        sacCode={sacCode ?? ''}
        savedTransaction={savedTransaction}
        gstRatePercent={gstRatePercent}
        isFreshlyCreated={isFreshlyCreated}
        isSubmitting={isSubmitting || readOnly}
        readOnly={readOnly}
        draftDocuments={draftDocuments}
        existingDocuments={existingDocuments ?? []}
        onSelectDraftDocument={handleSelectDraftDocument}
        onClearDraftDocument={handleClearDraftDocument}
        onPurchaseRuleBlockChange={setIsPurchaseRuleBlocked}
        onCreditBlockChange={setIsCreditBlocked}
        onPurchaseRuleMetaChange={setPurchaseRuleMeta}
        onTransactionPreviewLoadingChange={setIsTransactionPreviewLoading}
        onBranchChange={setSelectedBranchId}
        transactionDatePolicy={transactionDatePolicy}
      />

      <PurchaseCdfDeclarationModal
        open={isCdfModalOpen}
        onOpenChange={handleCdfModalOpenChange}
        initialValues={cdfDeclarationValues ?? undefined}
        onConfirm={handleConfirmCdfDeclaration}
      />
    </Form>
  );
};

export default PurchaseForm;
