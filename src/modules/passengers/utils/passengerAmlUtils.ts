import * as yup from 'yup';
import {
  PassengerEntityTypeEnum,
  PassengerNationalityTypeEnum,
  PassengerOtherIdProofTypeEnum,
  PassengerResidentStatusEnum,
  type PassengerEntityType,
  type PassengerAmlPartyProfile,
  type PassengerNationalityType,
  type PassengerOtherIdProofType,
  type PassengerResidentStatus,
  type IPassengerAmlVerificationValues,
  type IPassengerLookupReferenceSnapshot,
  type IPassengerLookupSnapshot,
  type IPassengerPassengerDetailsValues,
} from '../types/passengerTypes';
import type { IPurchaseFormValues } from '@/modules/purchase/types/purchaseTypes';
import { shouldShowPassengerOtherDocumentValidityFields } from './passengerOtherDocumentRules';
import {
  getPassengerPanNumberError,
  getPassengerPanNumberFormatError,
  getPassengerOtherDocumentNumberFormatError,
  getPassengerPassportNumberFormatError,
  isPassengerPanHolderRelationRequired,
  isPassengerPanRequired,
  isPassengerPassportRequired,
  getPassengerArrivalDateOrderError,
  getPassengerDepartureDateOrderError,
  isPassengerArrivalDateRequired,
} from './passengerIdentityRules';
import { PASSENGER_IDENTITY_TEXT } from '../constants/passengerConstants';

export const createStaticPassengerSelectOptions =
  <T extends string>(options: ReadonlyArray<{ value: T; label: string }>) =>
  async () => ({ options: options.map(option => ({ ...option })) });

export const PASSENGER_NATIONALITY_OPTIONS = [
  { value: PassengerNationalityTypeEnum.INDIAN, label: 'Indian' },
  { value: PassengerNationalityTypeEnum.NRI, label: 'NRI' },
  { value: PassengerNationalityTypeEnum.FOREIGNER, label: 'Foreigner' },
] as const satisfies ReadonlyArray<{
  value: PassengerNationalityType;
  label: string;
}>;

export const PASSENGER_RESIDENT_STATUS_OPTIONS = [
  { value: PassengerResidentStatusEnum.RESIDENT, label: 'Resident' },
  { value: PassengerResidentStatusEnum.NON_RESIDENT, label: 'Non Resident' },
  { value: PassengerResidentStatusEnum.FOREIGNER, label: 'Foreigner' },
] as const satisfies ReadonlyArray<{
  value: PassengerResidentStatus;
  label: string;
}>;

export const PASSENGER_OTHER_ID_PROOF_OPTIONS = [
  { value: PassengerOtherIdProofTypeEnum.AADHAAR, label: 'Aadhaar' },
  {
    value: PassengerOtherIdProofTypeEnum.DRIVING_LICENSE,
    label: 'Driving License',
  },
  { value: PassengerOtherIdProofTypeEnum.PAN, label: 'PAN' },
  { value: PassengerOtherIdProofTypeEnum.VOTER_ID, label: 'Voter ID' },
] as const satisfies ReadonlyArray<{
  value: PassengerOtherIdProofType;
  label: string;
}>;

export const createPassengerAmlDefaultValues = (
  entityType: PassengerEntityType = PassengerEntityTypeEnum.CORPORATE,
  selectedPartyProfile?: PassengerAmlPartyProfile | null
): IPassengerAmlVerificationValues => {
  const resolvedPartyProfile = selectedPartyProfile ?? null;
  const resolvedEntityType =
    entityType === PassengerEntityTypeEnum.INDIVIDUAL
      ? PassengerEntityTypeEnum.INDIVIDUAL
      : PassengerEntityTypeEnum.CORPORATE;
  const shouldPrefillFromPartyProfile =
    resolvedEntityType === PassengerEntityTypeEnum.CORPORATE;

  return {
    entityType: resolvedEntityType,
    isIndianNationality:
      resolvedEntityType === PassengerEntityTypeEnum.CORPORATE,
    panNumber: shouldPrefillFromPartyProfile
      ? (resolvedPartyProfile?.panNo ?? '')
      : '',
    panHolderName: shouldPrefillFromPartyProfile
      ? (resolvedPartyProfile?.panName ?? resolvedPartyProfile?.name ?? '')
      : '',
    panDob: shouldPrefillFromPartyProfile
      ? (resolvedPartyProfile?.panDob ?? '')
      : '',
    passportPassengerName: '',
    passportNumber: '',
    passportIssueAt: '',
    passportIssueDate: '',
    passportExpiryDate: '',
  };
};

export const createPassengerDetailsDefaultValues = (
  entityType: PassengerEntityType = PassengerEntityTypeEnum.CORPORATE,
  verifiedAmlValues?: IPassengerAmlVerificationValues | null
): IPassengerPassengerDetailsValues => {
  const resolvedEntityType =
    entityType === PassengerEntityTypeEnum.INDIVIDUAL
      ? PassengerEntityTypeEnum.INDIVIDUAL
      : PassengerEntityTypeEnum.CORPORATE;

  const isIndianNationality =
    verifiedAmlValues?.isIndianNationality ??
    resolvedEntityType === PassengerEntityTypeEnum.CORPORATE;

  return {
    entityType: resolvedEntityType,
    nationalityType: isIndianNationality
      ? PassengerNationalityTypeEnum.INDIAN
      : PassengerNationalityTypeEnum.NRI,
    residentStatus: PassengerResidentStatusEnum.RESIDENT,
    countryId: '',
    stateId: '',
    locationId: '',
    city: '',
    address1: '',
    address2: '',
    email: '',
    contactNo: '',
    panNumber: verifiedAmlValues?.panNumber ?? '',
    panHolderName: verifiedAmlValues?.panHolderName ?? '',
    panDob: verifiedAmlValues?.panDob ?? '',
    panHolderRelationType: '',
    paidByPanNumber: '',
    paidByPanHolderName: '',
    paidByPanDob: '',
    gstNumber: '',
    gstStateId: '',
    isPep: false,
    passportPassengerName: verifiedAmlValues?.passportPassengerName ?? '',
    passportNumber: verifiedAmlValues?.passportNumber ?? '',
    passportIssueAt: verifiedAmlValues?.passportIssueAt ?? '',
    passportIssueDate: verifiedAmlValues?.passportIssueDate ?? '',
    passportExpiryDate: verifiedAmlValues?.passportExpiryDate ?? '',
    arrivalDate: '',
    otherDocuments: [
      {
        documentType: '',
        documentNumber: '',
        validTill: '',
        issueAt: '',
        issueDate: '',
        expiryDate: '',
        documentFile: '',
      },
    ],
  };
};

const resolveSnapshotId = (
  value: IPassengerLookupReferenceSnapshot | string | null | undefined
): string => {
  if (typeof value === 'string') {
    return value.trim();
  }
  if (!value?.id) {
    return '';
  }
  return String(value.id).trim();
};

const asText = (value: string | null | undefined) =>
  typeof value === 'string' ? value : '';

export const PASSENGER_PASSPORT_LOOKUP_EXCLUDED_FIELDS = [
  'panNumber',
  'panHolderName',
  'panDob',
  'panHolderRelationType',
  'paidByPanNumber',
  'paidByPanHolderName',
  'paidByPanDob',
] as const;

export const mapPassengerSnapshotToPurchaseFormValues = (
  snapshot: IPassengerLookupSnapshot
): Partial<IPurchaseFormValues> => ({
  entityType: asText(snapshot.entityType),
  passengerInfoCaptured: false,
  panNumber: asText(snapshot.panNumber),
  panHolderName: asText(snapshot.panHolderName),
  panDob: asText(snapshot.panDob),
  passportNumber: asText(snapshot.passportNumber),
  passportPassengerName: asText(snapshot.passportPassengerName),
  passportIssueAt: asText(snapshot.passportIssueAt),
  passportIssueDate: asText(snapshot.passportIssueDate),
  passportExpiryDate: asText(snapshot.passportExpiryDate),
  nationalityType: asText(snapshot.nationalityType),
  residentStatus: resolveSnapshotId(snapshot.residentStatus),
  countryId: asText(snapshot.countryId) || resolveSnapshotId(snapshot.country),
  stateId: asText(snapshot.stateId) || resolveSnapshotId(snapshot.state),
  locationId:
    asText(snapshot.locationId) || resolveSnapshotId(snapshot.location),
  city: asText(snapshot.city),
  address1: asText(snapshot.address1),
  address2: asText(snapshot.address2),
  email: asText(snapshot.email),
  contactNo: asText(snapshot.contactNo),
  panHolderRelationType: asText(snapshot.panHolderRelationType),
  paidByPanNumber: asText(snapshot.paidByPanNumber),
  paidByPanHolderName: asText(snapshot.paidByPanHolderName),
  paidByPanDob: asText(snapshot.paidByPanDob),
  gstNumber: asText(snapshot.gstNumber),
  gstStateId:
    asText(snapshot.gstStateId) || resolveSnapshotId(snapshot.gstState),
  isPep: Boolean(snapshot.isPep),
  arrivalDate: asText(snapshot.arrivalDate),
});

const isPanValidationRequired = (values: {
  entityType?: string;
  isIndianNationality?: boolean;
}) =>
  values.entityType === PassengerEntityTypeEnum.CORPORATE ||
  (values.entityType === PassengerEntityTypeEnum.INDIVIDUAL &&
    values.isIndianNationality !== false);

const isPassportValidationRequired = (values: {
  entityType?: string;
  isIndianNationality?: boolean;
}) =>
  values.entityType === PassengerEntityTypeEnum.INDIVIDUAL &&
  values.isIndianNationality === false;

const requiredText = (message: string) => yup.string().trim().required(message);

const optionalText = () => yup.string().trim().default('');

export const createPassengerAmlVerificationSchema = () =>
  yup.object({
    entityType: yup
      .mixed<
        (typeof PassengerEntityTypeEnum)[keyof typeof PassengerEntityTypeEnum]
      >()
      .oneOf(Object.values(PassengerEntityTypeEnum))
      .required(),
    isIndianNationality: yup.boolean().required(),
    panNumber: optionalText()
      .when(['entityType', 'isIndianNationality'], {
        is: (entityType: string, isIndianNationality: boolean) =>
          isPanValidationRequired({ entityType, isIndianNationality }),
        then: () => requiredText('PAN number is required'),
        otherwise: schema => schema.default(''),
      })
      .test(
        'pan-format',
        PASSENGER_IDENTITY_TEXT.panNumberInvalid,
        value => !getPassengerPanNumberFormatError(value)
      ),
    panHolderName: optionalText().when(['entityType', 'isIndianNationality'], {
      is: (entityType: string, isIndianNationality: boolean) =>
        isPanValidationRequired({ entityType, isIndianNationality }),
      then: () => requiredText('PAN holder name is required'),
      otherwise: schema => schema.default(''),
    }),
    panDob: yup
      .string()
      .trim()
      .when(['entityType', 'isIndianNationality'], {
        is: (entityType: string, isIndianNationality: boolean) =>
          isPanValidationRequired({ entityType, isIndianNationality }),
        then: schema => schema.required('PAN holder DOB is required'),
        otherwise: schema => schema.default(''),
      }),
    passportNumber: optionalText()
      .when(['entityType', 'isIndianNationality'], {
        is: (entityType: string, isIndianNationality: boolean) =>
          isPassportValidationRequired({ entityType, isIndianNationality }),
        then: schema => schema.required('Passport number is required'),
        otherwise: schema => schema.default(''),
      })
      .test(
        'passport-number-format',
        PASSENGER_IDENTITY_TEXT.passportNumberInvalid,
        function (value) {
          const formatError = getPassengerPassportNumberFormatError(value);

          if (!formatError) {
            return true;
          }

          return this.createError({ message: formatError });
        }
      ),
    passportPassengerName: optionalText().test(
      'passport-passenger-name-required',
      PASSENGER_IDENTITY_TEXT.passportPassengerNameRequired,
      function (value) {
        if (
          !isPassengerPassportRequired({
            ...this.parent,
            passportPassengerName: value,
          })
        ) {
          return true;
        }
        return Boolean(String(value ?? '').trim());
      }
    ),
    passportIssueAt: optionalText().when(
      ['entityType', 'isIndianNationality'],
      {
        is: (entityType: string, isIndianNationality: boolean) =>
          isPassportValidationRequired({ entityType, isIndianNationality }),
        then: schema => schema.required('Passport issue place is required'),
        otherwise: schema => schema.default(''),
      }
    ),
    passportIssueDate: yup
      .string()
      .trim()
      .when(['entityType', 'isIndianNationality'], {
        is: (entityType: string, isIndianNationality: boolean) =>
          isPassportValidationRequired({ entityType, isIndianNationality }),
        then: schema => schema.required('Passport issue date is required'),
        otherwise: schema => schema.default(''),
      }),
    passportExpiryDate: yup
      .string()
      .trim()
      .when(['entityType', 'isIndianNationality'], {
        is: (entityType: string, isIndianNationality: boolean) =>
          isPassportValidationRequired({ entityType, isIndianNationality }),
        then: schema =>
          schema
            .required('Passport expiry date is required')
            .test(
              'passport-date-order',
              'Passport expiry date must be after issue date',
              function (value) {
                const issueDate = this.parent.passportIssueDate as
                  | string
                  | undefined;
                if (!issueDate || !value) {
                  return true;
                }

                return new Date(value) >= new Date(issueDate);
              }
            ),
        otherwise: schema => schema.default(''),
      }),
    countryId: yup
      .string()
      .trim()
      .when(['entityType', 'isIndianNationality'], {
        is: (entityType: string, isIndianNationality: boolean) =>
          isPassportValidationRequired({ entityType, isIndianNationality }),
        then: schema => schema.required('Country is required'),
        otherwise: schema => schema.default(''),
      }),
  });

const passengerOtherDocumentSchema = yup
  .object({
    documentType: yup
      .mixed<PassengerOtherIdProofType | ''>()
      .oneOf([...Object.values(PassengerOtherIdProofTypeEnum), ''] as const)
      .required('Document type is required'),
    documentNumber: optionalText().test(
      'document-number-format',
      PASSENGER_IDENTITY_TEXT.aadhaarNumberInvalid,
      function (value) {
        const formatError = getPassengerOtherDocumentNumberFormatError(
          this.parent.documentType,
          value
        );

        if (!formatError) {
          return true;
        }

        return this.createError({ message: formatError });
      }
    ),
    validTill: yup
      .string()
      .trim()
      .default('')
      .when('documentType', {
        is: (documentType: string) =>
          shouldShowPassengerOtherDocumentValidityFields(documentType),
        then: schema => schema.required('Valid till is required'),
        otherwise: schema => schema.default(''),
      }),
    documentFile: yup.string().trim().default(''),
  })
  .required();

export const createPassengerDetailsSchema = () =>
  yup.object({
    entityType: yup
      .mixed<
        (typeof PassengerEntityTypeEnum)[keyof typeof PassengerEntityTypeEnum]
      >()
      .oneOf(Object.values(PassengerEntityTypeEnum))
      .required(),
    nationalityType: yup
      .mixed<PassengerNationalityType | ''>()
      .oneOf([...Object.values(PassengerNationalityTypeEnum), ''] as const)
      .required('Nationality is required'),
    residentStatus: yup
      .mixed<PassengerResidentStatus | ''>()
      .oneOf([...Object.values(PassengerResidentStatusEnum), ''] as const)
      .required('Resident status is required'),
    countryId: yup.string().trim().required('Country is required'),
    stateId: yup.string().trim().default(''),
    locationId: yup.string().trim().default(''),
    city: yup.string().trim().default(''),
    address1: yup.string().trim().default(''),
    address2: yup.string().trim().default(''),
    email: yup.string().trim().default(''),
    contactNo: yup.string().trim().default(''),
    panNumber: optionalText().test(
      'pan-required',
      PASSENGER_IDENTITY_TEXT.panNumberRequired,
      function (value) {
        const error = getPassengerPanNumberError({
          ...this.parent,
          panNumber: value,
        });
        if (!error) {
          return true;
        }
        return this.createError({ message: error });
      }
    ),
    panHolderName: optionalText().test(
      'pan-holder-name-required',
      PASSENGER_IDENTITY_TEXT.panHolderNameRequired,
      function (value) {
        if (!isPassengerPanRequired({ ...this.parent, panHolderName: value })) {
          return true;
        }
        return Boolean(String(value ?? '').trim());
      }
    ),
    panDob: yup
      .string()
      .trim()
      .test(
        'pan-dob-required',
        PASSENGER_IDENTITY_TEXT.panDobRequired,
        function (value) {
          if (!isPassengerPanRequired({ ...this.parent, panDob: value })) {
            return true;
          }
          return Boolean(String(value ?? '').trim());
        }
      ),
    panHolderRelationType: yup
      .string()
      .trim()
      .test(
        'pan-relation-required',
        PASSENGER_IDENTITY_TEXT.panHolderRelationRequired,
        function (value) {
          if (
            !isPassengerPanHolderRelationRequired({
              ...this.parent,
              panHolderRelationType: value,
            })
          ) {
            return true;
          }
          return Boolean(String(value ?? '').trim());
        }
      ),
    paidByPanNumber: optionalText().test(
      'paid-by-pan-format',
      PASSENGER_IDENTITY_TEXT.panNumberInvalid,
      value => !getPassengerPanNumberFormatError(value)
    ),
    paidByPanHolderName: optionalText(),
    paidByPanDob: yup.string().trim().default(''),
    gstNumber: yup.string().trim().default(''),
    gstStateId: yup.string().trim().default(''),
    isPep: yup.boolean().default(false),
    passportNumber: optionalText()
      .test(
        'passport-number-required',
        PASSENGER_IDENTITY_TEXT.passportNumberRequired,
        function (value) {
          if (
            !isPassengerPassportRequired({
              ...this.parent,
              passportNumber: value,
            })
          ) {
            return true;
          }
          return Boolean(String(value ?? '').trim());
        }
      )
      .test(
        'passport-number-format',
        PASSENGER_IDENTITY_TEXT.passportNumberInvalid,
        function (value) {
          const formatError = getPassengerPassportNumberFormatError(value);

          if (!formatError) {
            return true;
          }

          return this.createError({ message: formatError });
        }
      ),
    passportPassengerName: optionalText().test(
      'passport-passenger-name-required',
      PASSENGER_IDENTITY_TEXT.passportPassengerNameRequired,
      function (value) {
        if (
          !isPassengerPassportRequired({
            ...this.parent,
            passportPassengerName: value,
          })
        ) {
          return true;
        }
        return Boolean(String(value ?? '').trim());
      }
    ),
    passportIssueAt: optionalText().test(
      'passport-issue-at-required',
      PASSENGER_IDENTITY_TEXT.passportIssuePlaceRequired,
      function (value) {
        if (
          !isPassengerPassportRequired({
            ...this.parent,
            passportIssueAt: value,
          })
        ) {
          return true;
        }
        return Boolean(String(value ?? '').trim());
      }
    ),
    passportIssueDate: yup
      .string()
      .trim()
      .test(
        'passport-issue-date-required',
        PASSENGER_IDENTITY_TEXT.passportIssueDateRequired,
        function (value) {
          if (
            !isPassengerPassportRequired({
              ...this.parent,
              passportIssueDate: value,
            })
          ) {
            return true;
          }
          return Boolean(String(value ?? '').trim());
        }
      ),
    passportExpiryDate: yup
      .string()
      .trim()
      .test(
        'passport-expiry-date-required',
        PASSENGER_IDENTITY_TEXT.passportExpiryDateRequired,
        function (value) {
          if (
            !isPassengerPassportRequired({
              ...this.parent,
              passportExpiryDate: value,
            })
          ) {
            return true;
          }
          if (!String(value ?? '').trim()) {
            return false;
          }
          const issueDate = this.parent.passportIssueDate as string | undefined;
          if (!issueDate || !value) {
            return true;
          }
          return new Date(value) >= new Date(issueDate);
        }
      ),
    arrivalDate: yup
      .string()
      .trim()
      .test(
        'arrival-date-required',
        PASSENGER_IDENTITY_TEXT.arrivalDateRequired,
        function (value) {
          if (
            !isPassengerArrivalDateRequired({
              ...this.parent,
              arrivalDate: value,
            })
          ) {
            return true;
          }
          return Boolean(String(value ?? '').trim());
        }
      )
      .test(
        'arrival-date-order',
        PASSENGER_IDENTITY_TEXT.arrivalDateAfterTransactionDate,
        function (value) {
          const arrivalError = getPassengerArrivalDateOrderError(
            value,
            this.parent.transactionDate as string | undefined
          );

          if (!arrivalError) {
            return true;
          }

          return this.createError({ message: arrivalError });
        }
      ),
    travelDepartureDate: yup
      .string()
      .trim()
      .default('')
      .test(
        'departure-date-order',
        PASSENGER_IDENTITY_TEXT.departureDateBeforeTransactionDate,
        function (value) {
          const departureError = getPassengerDepartureDateOrderError(
            value,
            this.parent.transactionDate as string | undefined,
            this.parent.transactionType as string | undefined
          );

          if (!departureError) {
            return true;
          }

          return this.createError({ message: departureError });
        }
      ),
    otherDocuments: yup.array().of(passengerOtherDocumentSchema).default([]),
  });
