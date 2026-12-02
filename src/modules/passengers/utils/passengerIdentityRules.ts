import {
  PassengerEntityTypeEnum,
  PassengerNationalityTypeEnum,
  PassengerOtherIdProofTypeEnum,
} from '../types/passengerTypes';
import { TransactionTypeEnum } from '@/modules/transactions';
import { isCorporateIndividualPurchasePage } from '@/pages/purchase/[slug]/purchasePage.enum';
import type { PurchasePageType } from '@/pages/purchase/[slug]/purchasePage.enum';
import { isPassengerOtherDocumentComplete } from './passengerOtherDocumentRules';
import { PASSENGER_IDENTITY_TEXT } from '../constants/passengerConstants';

export const PASSPORT_NUMBER_PATTERN = /^[A-Z0-9]{8}$/i;
export const TRAVEL_TICKET_NUMBER_PATTERN = /^\d{13}$/;
export const AADHAAR_NUMBER_PATTERN = /^\d{12}$/;
export const PAN_NUMBER_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/i;

const hasIdentityFieldValue = (value?: string | null) =>
  Boolean(String(value ?? '').trim());

export const getPassengerPanNumberFormatError = (
  panNumber?: string | null
) => {
  if (!hasIdentityFieldValue(panNumber)) {
    return undefined;
  }

  if (!PAN_NUMBER_PATTERN.test(String(panNumber).trim())) {
    return PASSENGER_IDENTITY_TEXT.panNumberInvalid;
  }

  return undefined;
};

export const isValidPanNumberFormat = (value?: string | null) =>
  !getPassengerPanNumberFormatError(value);

/** True only when a value is present and matches Indian PAN format. */
export const isCompleteValidPanNumber = (value?: string | null) =>
  hasIdentityFieldValue(value) && isValidPanNumberFormat(value);

export interface TtDealLockedIdentityFields {
  panNumber: boolean;
  panHolderName: boolean;
  panDob: boolean;
  passportPassengerName: boolean;
  passportNumber: boolean;
}

export interface TtDealIdentityRow {
  dealCoverId?: string | null;
  dealCoverSnapshot?: Record<string, unknown> | null;
}

export const EMPTY_TT_DEAL_LOCKED_IDENTITY_FIELDS: TtDealLockedIdentityFields =
  {
    panNumber: false,
    panHolderName: false,
    panDob: false,
    passportPassengerName: false,
    passportNumber: false,
  };

const readDealSnapshotText = (
  snapshot: Record<string, unknown> | null | undefined,
  key: string
) => String(snapshot?.[key] ?? '').trim();

/**
 * Resolve which passenger identity fields were supplied by an attached TT deal
 * cover so only deal-originated fields are locked during transaction creation.
 */
export const getTtDealLockedIdentityFields = (
  transactions?: ReadonlyArray<TtDealIdentityRow | null | undefined> | null
): TtDealLockedIdentityFields => {
  const locked = { ...EMPTY_TT_DEAL_LOCKED_IDENTITY_FIELDS };

  for (const row of transactions ?? []) {
    if (!hasIdentityFieldValue(row?.dealCoverId)) {
      continue;
    }

    const snapshot = row?.dealCoverSnapshot;
    if (!snapshot || typeof snapshot !== 'object') {
      continue;
    }

    if (readDealSnapshotText(snapshot, 'passengerPan')) {
      locked.panNumber = true;
      if (readDealSnapshotText(snapshot, 'passengerPanHolder')) {
        locked.panHolderName = true;
      }
      if (readDealSnapshotText(snapshot, 'passengerPanDob')) {
        locked.panDob = true;
      }
    }

    if (readDealSnapshotText(snapshot, 'passengerPassport')) {
      locked.passportNumber = true;
      if (readDealSnapshotText(snapshot, 'passengerName')) {
        locked.passportPassengerName = true;
      }
    }
  }

  return locked;
};

export const isPassengerTravelTicketFieldVisible = (values: {
  transactionType?: string | null;
  entityType?: string | null;
}) => {
  if (values.transactionType !== TransactionTypeEnum.SALE) {
    return false;
  }

  return (
    values.entityType === PassengerEntityTypeEnum.CORPORATE ||
    values.entityType === PassengerEntityTypeEnum.INDIVIDUAL
  );
};

export const getPassengerPassportNumberFormatError = (
  passportNumber?: string | null
) => {
  if (!hasIdentityFieldValue(passportNumber)) {
    return undefined;
  }

  if (!PASSPORT_NUMBER_PATTERN.test(String(passportNumber).trim())) {
    return PASSENGER_IDENTITY_TEXT.passportNumberInvalid;
  }

  return undefined;
};

export const getTravelTicketNumberFormatError = (
  travelTicketNo?: string | null
) => {
  if (!hasIdentityFieldValue(travelTicketNo)) {
    return undefined;
  }

  if (!TRAVEL_TICKET_NUMBER_PATTERN.test(String(travelTicketNo).trim())) {
    return PASSENGER_IDENTITY_TEXT.travelTicketNoInvalid;
  }

  return undefined;
};

export const isValidPassportNumberFormat = (value?: string | null) =>
  !getPassengerPassportNumberFormatError(value);

export const isValidTravelTicketNumberFormat = (value?: string | null) =>
  !getTravelTicketNumberFormatError(value);

export const isValidAadhaarNumberFormat = (value?: string | null) =>
  !hasIdentityFieldValue(value) ||
  AADHAAR_NUMBER_PATTERN.test(String(value).trim());

export const getPassengerOtherDocumentNumberFormatError = (
  documentType?: string | null,
  documentNumber?: string | null
) => {
  if (!hasIdentityFieldValue(documentNumber)) {
    return undefined;
  }

  const normalizedType = String(documentType ?? '')
    .trim()
    .toUpperCase();

  if (
    normalizedType === PassengerOtherIdProofTypeEnum.AADHAAR &&
    !isValidAadhaarNumberFormat(documentNumber)
  ) {
    return PASSENGER_IDENTITY_TEXT.aadhaarNumberInvalid;
  }

  if (
    normalizedType === PassengerOtherIdProofTypeEnum.PAN &&
    !isValidPanNumberFormat(documentNumber)
  ) {
    return PASSENGER_IDENTITY_TEXT.panNumberInvalid;
  }

  return undefined;
};

type PassengerDetailsFormatValues = {
  purchasePageType?: PurchasePageType | null;
  transactionType?: string | null;
  entityType?: string | null;
  panNumber?: string | null;
  paidByPanNumber?: string | null;
  passportNumber?: string | null;
  travelTicketNo?: string | null;
  otherDocuments?: Array<{
    documentType?: string | null;
    documentNumber?: string | null;
  } | null> | null;
};

export const applyPassengerDetailsFormatErrors = (
  values: PassengerDetailsFormatValues,
  setError: (field: string, error: { type: string; message: string }) => void
) => {
  if (!isCorporateIndividualPurchasePage(values.purchasePageType)) {
    return true;
  }

  let isValid = true;

  const panFormatError = getPassengerPanNumberFormatError(values.panNumber);
  if (panFormatError) {
    setError('panNumber', {
      type: 'manual',
      message: panFormatError,
    });
    isValid = false;
  }

  const paidByPanFormatError = getPassengerPanNumberFormatError(
    values.paidByPanNumber
  );
  if (paidByPanFormatError) {
    setError('paidByPanNumber', {
      type: 'manual',
      message: paidByPanFormatError,
    });
    isValid = false;
  }

  const passportFormatError = getPassengerPassportNumberFormatError(
    values.passportNumber
  );
  if (passportFormatError) {
    setError('passportNumber', {
      type: 'manual',
      message: passportFormatError,
    });
    isValid = false;
  }

  if (isPassengerTravelTicketFieldVisible(values)) {
    const travelTicketFormatError = getTravelTicketNumberFormatError(
      values.travelTicketNo
    );
    if (travelTicketFormatError) {
      setError('travelTicketNo', {
        type: 'manual',
        message: travelTicketFormatError,
      });
      isValid = false;
    }
  }

  (values.otherDocuments ?? []).forEach((document, index) => {
    const documentFormatError = getPassengerOtherDocumentNumberFormatError(
      document?.documentType,
      document?.documentNumber
    );

    if (!documentFormatError) {
      return;
    }

    setError(`otherDocuments.${index}.documentNumber`, {
      type: 'manual',
      message: documentFormatError,
    });
    isValid = false;
  });

  return isValid;
};

export type PassengerIdentityValues = {
  entityType?: string | null;
  nationalityType?: string | null;
  panNumber?: string | null;
  panHolderName?: string | null;
  panDob?: string | null;
  panHolderRelationType?: string | null;
  passportPassengerName?: string | null;
  passportNumber?: string | null;
  passportIssueAt?: string | null;
  passportIssueDate?: string | null;
  passportExpiryDate?: string | null;
  arrivalDate?: string | null;
  otherDocuments?: Array<Record<string, unknown> | null | undefined> | null;
};

const trim = (value?: string | null) => String(value ?? '').trim();

const isIndianNationality = (values: PassengerIdentityValues) =>
  values.nationalityType === PassengerNationalityTypeEnum.INDIAN;

const isCorporateEntity = (values: PassengerIdentityValues) =>
  values.entityType === PassengerEntityTypeEnum.CORPORATE;

const isForeignNationality = (values: PassengerIdentityValues) =>
  values.nationalityType === PassengerNationalityTypeEnum.NRI ||
  values.nationalityType === PassengerNationalityTypeEnum.FOREIGNER;

export const hasCompletePassengerPanValues = (
  values: PassengerIdentityValues
) =>
  Boolean(
    trim(values.panNumber) && trim(values.panHolderName) && trim(values.panDob)
  );

export const hasAnyPassengerPanValue = (values: PassengerIdentityValues) =>
  Boolean(
    trim(values.panNumber) || trim(values.panHolderName) || trim(values.panDob)
  );

export const hasCompletePassengerPassportValues = (
  values: PassengerIdentityValues
) =>
  Boolean(
    trim(values.passportPassengerName) &&
    trim(values.passportNumber) &&
    trim(values.passportIssueAt) &&
    trim(values.passportIssueDate) &&
    trim(values.passportExpiryDate)
  );

export const hasAnyPassengerPassportValue = (values: PassengerIdentityValues) =>
  Boolean(
    trim(values.passportPassengerName) ||
    trim(values.passportNumber) ||
    trim(values.passportIssueAt) ||
    trim(values.passportIssueDate) ||
    trim(values.passportExpiryDate)
  );

export const hasCompletePassengerOtherDocuments = (
  values: PassengerIdentityValues
) =>
  (values.otherDocuments ?? []).some(row =>
    isPassengerOtherDocumentComplete(row)
  );

export const isPassengerPanRequired = (values: PassengerIdentityValues) => {
  if (isCorporateEntity(values)) {
    return true;
  }

  if (!isIndianNationality(values)) {
    return false;
  }

  if (hasAnyPassengerPanValue(values)) {
    return true;
  }

  return (
    !hasCompletePassengerPassportValues(values) &&
    !hasCompletePassengerOtherDocuments(values)
  );
};

export const isPassengerPanHolderRelationRequired = (
  values: PassengerIdentityValues
) => isPassengerPanRequired(values);

export const isPassengerPassportRequired = (
  values: PassengerIdentityValues
) => {
  if (isForeignNationality(values)) {
    return true;
  }

  if (!isIndianNationality(values)) {
    return false;
  }

  return hasAnyPassengerPassportValue(values);
};

export const isPassengerArrivalDateRequired = (
  values: PassengerIdentityValues
) => isForeignNationality(values);

const toPassengerCalendarDate = (value?: string | null) => {
  const normalized = String(value ?? '').trim();
  if (!normalized) {
    return null;
  }

  const isoMatch = normalized.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) {
    return isoMatch[1];
  }

  const displayMatch = normalized.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (displayMatch) {
    return `${displayMatch[3]}-${displayMatch[2]}-${displayMatch[1]}`;
  }

  return null;
};

export const getPassengerArrivalDateOrderError = (
  arrivalDate?: string | null,
  transactionDate?: string | null
) => {
  const arrival = toPassengerCalendarDate(arrivalDate);
  const transaction = toPassengerCalendarDate(transactionDate);

  // Purchase and sale: arrival must be on or before the transaction date.
  if (!arrival || !transaction || arrival <= transaction) {
    return null;
  }

  return PASSENGER_IDENTITY_TEXT.arrivalDateAfterTransactionDate;
};

export const getPassengerDepartureDateOrderError = (
  departureDate?: string | null,
  transactionDate?: string | null,
  transactionType?: string | null
) => {
  // Sale only: departure must be on or after the transaction date.
  if (transactionType !== TransactionTypeEnum.SALE) {
    return null;
  }

  const departure = toPassengerCalendarDate(departureDate);
  const transaction = toPassengerCalendarDate(transactionDate);

  if (!departure || !transaction || departure >= transaction) {
    return null;
  }

  return PASSENGER_IDENTITY_TEXT.departureDateBeforeTransactionDate;
};

export const applyPassengerTransactionDateOrderErrors = (
  values: {
    arrivalDate?: string | null;
    travelDepartureDate?: string | null;
    transactionDate?: string | null;
    transactionType?: string | null;
  },
  setError: (field: string, error: { type: string; message: string }) => void
) => {
  let isValid = true;

  const arrivalError = getPassengerArrivalDateOrderError(
    values.arrivalDate,
    values.transactionDate
  );
  if (arrivalError) {
    setError('arrivalDate', { type: 'manual', message: arrivalError });
    isValid = false;
  }

  const departureError = getPassengerDepartureDateOrderError(
    values.travelDepartureDate,
    values.transactionDate,
    values.transactionType
  );
  if (departureError) {
    setError('travelDepartureDate', {
      type: 'manual',
      message: departureError,
    });
    isValid = false;
  }

  return isValid;
};

export const isPassengerOtherDocumentsRequired = (
  values: PassengerIdentityValues
) => {
  if (!isIndianNationality(values)) {
    return false;
  }

  return (
    !hasCompletePassengerPanValues(values) &&
    !hasCompletePassengerPassportValues(values)
  );
};

export const isIndianPassengerIdentitySatisfied = (
  values: PassengerIdentityValues
) => {
  if (!isIndianNationality(values)) {
    return true;
  }

  if (isCorporateEntity(values)) {
    return hasCompletePassengerPanValues(values);
  }

  return (
    hasCompletePassengerPanValues(values) ||
    hasCompletePassengerPassportValues(values) ||
    hasCompletePassengerOtherDocuments(values)
  );
};

export const getPassengerPanNumberError = (values: PassengerIdentityValues) => {
  const formatError = getPassengerPanNumberFormatError(values.panNumber);
  if (formatError) {
    return formatError;
  }

  if (trim(values.panNumber)) {
    return undefined;
  }

  if (!isPassengerPanRequired(values)) {
    return undefined;
  }

  if (
    !isCorporateEntity(values) &&
    isIndianNationality(values) &&
    !hasAnyPassengerPanValue(values)
  ) {
    return PASSENGER_IDENTITY_TEXT.indianIdentityRequired;
  }

  return PASSENGER_IDENTITY_TEXT.panNumberRequired;
};
