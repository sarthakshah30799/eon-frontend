import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { Button, Modal } from '@/components/ui';
import { useDebounce } from '@/hooks';
import { useListCountryProfiles } from '@/modules/countryProfile/hooks';
import type { IPurchaseFormValues } from '@/modules/purchase/types/purchaseTypes';
import type {
  PassengerAmlPartyProfile,
  PassengerEntityType,
  PassengerNationalityType,
  IPassengerAmlVerifiedPayload,
  IPassengerLookupSnapshot,
  IPassengerPanVerificationRequest,
  IPassengerPassportVerificationRequest,
} from '../types/passengerTypes';
import {
  PassengerEntityTypeEnum,
  PassengerNationalityTypeEnum,
} from '../types/passengerTypes';
import {
  createPassengerAmlDefaultValues,
  createPassengerDetailsDefaultValues,
  PASSENGER_PAN_VERIFICATION_FIELDS,
  PASSENGER_PASSPORT_VERIFICATION_FIELDS,
} from '../schema/passengerAmlSchema';
import {
  usePassengerAmlVerification,
  usePassengerPassportLookup,
} from '../hooks';
import { PassengerAmlVerificationStepForm } from '../forms/PassengerAmlVerificationStepForm';
import { PassengerAmlDetailsStepForm } from '../forms/PassengerAmlDetailsStepForm';
import {
  mapPassengerSnapshotToPurchaseFormValues,
  PASSENGER_PASSPORT_LOOKUP_EXCLUDED_FIELDS,
} from '../utils/passengerAmlUtils';
import { PASSENGER_IDENTITY_TEXT } from '../constants/passengerConstants';
import { TOUR_PASSENGER_TEXT } from '@/modules/purchase/constants/tourPassengerConstants';
import {
  applyPassengerDetailsFormatErrors,
  applyPassengerTransactionDateOrderErrors,
  getPassengerArrivalDateOrderError,
  getPassengerDepartureDateOrderError,
  getPassengerPanNumberFormatError,
  getPassengerPassportNumberFormatError,
  getPassengerOtherDocumentNumberFormatError,
  getTravelTicketNumberFormatError,
  isPassengerTravelTicketFieldVisible,
} from '../utils/passengerIdentityRules';

interface PassengerAmlVerificationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  entityType?: PassengerEntityType;
  selectedPartyProfile?: PassengerAmlPartyProfile | null;
  selectedPartyProfileLoading?: boolean;
  readOnly?: boolean;
  showTourPassenger?: boolean;
  tourPassengerCount?: number;
  tourPassengerSummary?: string;
  tourPassengerDialogOpen?: boolean;
  onOpenTourPassengers?: () => void;
  onVerified: (value: IPassengerAmlVerifiedPayload) => void;
}

type PassengerModalStep = 'verification' | 'details';
type VerificationMode = 'pan' | 'passport';

const getVerificationMode = (
  entityType: PassengerEntityType,
  nationalityType?: PassengerNationalityType | string | null
): VerificationMode =>
  entityType === PassengerEntityTypeEnum.CORPORATE ||
  nationalityType === PassengerNationalityTypeEnum.INDIAN
    ? 'pan'
    : 'passport';

const getPanSnapshot = (values: IPurchaseFormValues) => ({
  panNumber: values.panNumber,
  panHolderName: values.panHolderName,
  panDob: values.panDob,
});

const getPassportSnapshot = (values: IPurchaseFormValues) => ({
  passportPassengerName: values.passportPassengerName,
  passportNumber: values.passportNumber,
  passportIssueAt: values.passportIssueAt,
  passportIssueDate: values.passportIssueDate,
  passportExpiryDate: values.passportExpiryDate,
  arrivalDate: values.arrivalDate,
});

const getFirstFormErrorMessage = (errors: unknown): string | null => {
  if (!errors || typeof errors !== 'object') {
    return null;
  }

  if (Array.isArray(errors)) {
    for (const item of errors) {
      const nestedMessage = getFirstFormErrorMessage(item);
      if (nestedMessage) {
        return nestedMessage;
      }
    }
    return null;
  }

  const record = errors as Record<string, unknown>;
  if (typeof record.message === 'string' && record.message.trim()) {
    return record.message.trim();
  }

  for (const [key, value] of Object.entries(record)) {
    if (key === 'message' || key === 'type' || key === 'ref' || key === 'types') {
      continue;
    }

    const nestedMessage = getFirstFormErrorMessage(value);
    if (nestedMessage) {
      return nestedMessage;
    }
  }

  return null;
};

const getVerificationSnapshot = (
  values: IPurchaseFormValues,
  mode: VerificationMode
) => (mode === 'pan' ? getPanSnapshot(values) : getPassportSnapshot(values));

const isSameSnapshot = (
  left: Record<string, unknown> | null,
  right: Record<string, unknown>
) => Boolean(left) && JSON.stringify(left) === JSON.stringify(right);

const getVerificationFields = (mode: VerificationMode) =>
  mode === 'pan'
    ? PASSENGER_PAN_VERIFICATION_FIELDS
    : PASSENGER_PASSPORT_VERIFICATION_FIELDS;

const hasCompletePanValues = (values: IPurchaseFormValues) =>
  Boolean(values.panNumber && values.panHolderName && values.panDob);

const hasCompletePassportValues = (values: IPurchaseFormValues) =>
  Boolean(
    values.passportPassengerName &&
    values.passportNumber &&
    values.passportIssueAt &&
    values.passportIssueDate &&
    values.passportExpiryDate
  );

const parseDateValue = (value?: string | null) => {
  const normalized = String(value ?? '').trim();
  if (!normalized) {
    return null;
  }

  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
};

const addMonths = (date: Date, months: number) => {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + months);
  return next;
};

const isPassportExpiryValidForTransactionDate = (
  passportExpiryDate?: string | null,
  transactionDate?: string | null
) => {
  const expiry = parseDateValue(passportExpiryDate);
  const transaction = parseDateValue(transactionDate);

  if (!expiry || !transaction) {
    return true;
  }

  return expiry > addMonths(transaction, 3);
};

const getDetailsFieldNames = () =>
  [
    'entityType',
    'nationalityType',
    'residentStatus',
    'countryId',
    'stateId',
    'panHolderRelationType',
    'paidByPanNumber',
    'paidByPanHolderName',
    'paidByPanDob',
    'email',
    'contactNo',
    'gstNumber',
    'gstStateId',
    'locationId',
    'city',
    'address1',
    'address2',
    'isPep',
    'panNumber',
    'panHolderName',
    'panDob',
    'passportPassengerName',
    'passportNumber',
    'passportIssueAt',
    'passportIssueDate',
    'passportExpiryDate',
    'arrivalDate',
    'travelAirlineId',
    'travelTicketNo',
    'travelRoute',
    'travelCountryId',
    'travelNoOfDays',
    'travelNoOfPax',
    'travelDepartureDate',
    'travelPnr',
    'travelVisa',
    'travelIsCisCountry',
    'otherDocuments',
  ] as const;

const PASSENGER_IDENTITY_LOOKUP_ERROR =
  'Unable to look up passenger details. Please try again.';

export const PassengerAmlVerificationModal = ({
  open,
  onOpenChange,
  entityType = PassengerEntityTypeEnum.CORPORATE,
  selectedPartyProfile,
  selectedPartyProfileLoading = false,
  readOnly = false,
  showTourPassenger = false,
  tourPassengerCount = 0,
  tourPassengerSummary = '',
  tourPassengerDialogOpen = false,
  onOpenTourPassengers,
  onVerified,
}: PassengerAmlVerificationModalProps) => {
  const form = useFormContext<IPurchaseFormValues>();
  const [internalStep, setInternalStep] =
    useState<PassengerModalStep>('verification');
  const [verificationStatus, setVerificationStatus] = useState<
    'idle' | 'checking' | 'valid' | 'invalid'
  >('idle');
  const [verificationMessage, setVerificationMessage] = useState<string | null>(
    null
  );
  const [detailsValidationMessage, setDetailsValidationMessage] = useState<
    string | null
  >(null);
  const [verifiedPanSnapshot, setVerifiedPanSnapshot] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [verifiedPassportSnapshot, setVerifiedPassportSnapshot] =
    useState<Record<string, unknown> | null>(null);
  const hasInitializedRef = useRef(false);
  const verificationRunIdRef = useRef(0);
  const passportAutoFillInProgressRef = useRef(false);
  const lastAutoVerifiedKeyRef = useRef<string | null>(null);
  const { verifyPan, verifyPassport, isVerifyingPan, isVerifyingPassport } =
    usePassengerAmlVerification();
  const {
    lookupPassport,
    lookupIdentity,
    isLookingUpPassport,
    isLookingUpIdentity,
    lookupIdentityError,
    resetIdentityLookup,
  } = usePassengerPassportLookup();
  const { data: countryProfilesResponse } = useListCountryProfiles({
    limit: 100,
    offset: 0,
    search: 'India',
  });
  const countryProfiles = useMemo(
    () => countryProfilesResponse?.data ?? [],
    [countryProfilesResponse]
  );

  const watchedEntityType = useWatch({
    control: form.control,
    name: 'entityType',
  });
  const watchedNationalityType = useWatch({
    control: form.control,
    name: 'nationalityType',
  });
  const watchedPanValues = useWatch({
    control: form.control,
    name: ['panNumber', 'panHolderName', 'panDob'] as const,
  });
  const watchedPassportValues = useWatch({
    control: form.control,
    name: [
      'passportPassengerName',
      'passportNumber',
      'passportIssueAt',
      'passportIssueDate',
      'passportExpiryDate',
      'arrivalDate',
    ] as const,
  });
  const watchedCountryId = useWatch({
    control: form.control,
    name: 'countryId',
  });
  const passengerInfoCaptured = useWatch({
    control: form.control,
    name: 'passengerInfoCaptured',
  });

  const isCorporate =
    (watchedEntityType || entityType) === PassengerEntityTypeEnum.CORPORATE;
  const verificationMode = getVerificationMode(
    (watchedEntityType || entityType) as PassengerEntityType,
    (watchedNationalityType ||
      PassengerNationalityTypeEnum.INDIAN) as PassengerNationalityType
  );
  const syncIndiaCountry = useCallback(() => {
    const indiaCountry =
      countryProfiles.find(
        country =>
          country.code?.toUpperCase?.() === 'IN' ||
          country.name?.toLowerCase?.() === 'india'
      ) ?? null;

    if (!indiaCountry || form.getValues('countryId') === indiaCountry.id) {
      return;
    }

    form.setValue('countryId', indiaCountry.id, {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: false,
    });
  }, [countryProfiles, form]);
  const clearVerificationState = useCallback(() => {
    setVerifiedPanSnapshot(null);
    setVerifiedPassportSnapshot(null);
    verificationRunIdRef.current += 1;
    lastAutoVerifiedKeyRef.current = null;
    setVerificationStatus('idle');
    setVerificationMessage(null);
  }, []);
  const applyPassengerLookupSnapshot = useCallback(
    (
      snapshot: IPassengerLookupSnapshot,
      options?: { excludePanIdentityFields?: boolean }
    ) => {
      const mappedValues = mapPassengerSnapshotToPurchaseFormValues(snapshot);
      const excludedFields = new Set<string>(['entityType']);
      if (options?.excludePanIdentityFields) {
        PASSENGER_PASSPORT_LOOKUP_EXCLUDED_FIELDS.forEach(field =>
          excludedFields.add(field)
        );
      }

      for (const [fieldName, fieldValue] of Object.entries(mappedValues)) {
        if (fieldValue === undefined || excludedFields.has(fieldName)) {
          continue;
        }

        form.setValue(fieldName as never, fieldValue as never, {
          shouldDirty: false,
          shouldTouch: false,
          shouldValidate: false,
        });
      }

      if (snapshot.id) {
        form.setValue('passengerId', String(snapshot.id), {
          shouldDirty: false,
          shouldTouch: false,
          shouldValidate: false,
        });
      }

      if (
        mappedValues.nationalityType === PassengerNationalityTypeEnum.INDIAN
      ) {
        syncIndiaCountry();
      }

      form.setValue('passengerInfoCaptured', false, {
        shouldDirty: false,
        shouldTouch: false,
        shouldValidate: false,
      });
      clearVerificationState();
    },
    [clearVerificationState, form, syncIndiaCountry]
  );
  const initializeValues = useCallback(() => {
    const amlDefaults = createPassengerAmlDefaultValues(
      entityType,
      selectedPartyProfile
    );
    const detailsDefaults = createPassengerDetailsDefaultValues(
      entityType,
      amlDefaults,
      selectedPartyProfile
    );
    const currentValues = form.getValues();
    const preferCurrent = <T,>(current: T, fallback: T): T => {
      if (typeof current === 'string') {
        return (String(current).trim() ? current : fallback) as T;
      }
      if (typeof current === 'boolean') {
        return current as T;
      }
      if (Array.isArray(current) && current.length > 0) {
        return current;
      }
      return fallback;
    };

    form.reset({
      ...currentValues,
      ...amlDefaults,
      ...detailsDefaults,
      entityType,
      // Keep TT-deal / already-typed passenger identity — do not wipe on open.
      passengerId: preferCurrent(currentValues.passengerId, ''),
      passengerInfoCaptured: currentValues.passengerInfoCaptured,
      purposeId: currentValues.purposeId || '',
      panNumber: preferCurrent(currentValues.panNumber, amlDefaults.panNumber),
      panHolderName: preferCurrent(
        currentValues.panHolderName,
        amlDefaults.panHolderName
      ),
      panDob: preferCurrent(currentValues.panDob, amlDefaults.panDob),
      passportPassengerName: preferCurrent(
        currentValues.passportPassengerName,
        amlDefaults.passportPassengerName
      ),
      passportNumber: preferCurrent(
        currentValues.passportNumber,
        amlDefaults.passportNumber
      ),
      passportIssueAt: preferCurrent(
        currentValues.passportIssueAt,
        detailsDefaults.passportIssueAt
      ),
      passportIssueDate: preferCurrent(
        currentValues.passportIssueDate,
        detailsDefaults.passportIssueDate
      ),
      passportExpiryDate: preferCurrent(
        currentValues.passportExpiryDate,
        detailsDefaults.passportExpiryDate
      ),
      nationalityType: preferCurrent(
        currentValues.nationalityType,
        detailsDefaults.nationalityType
      ),
      residentStatus: preferCurrent(
        currentValues.residentStatus,
        detailsDefaults.residentStatus
      ),
      countryId: preferCurrent(currentValues.countryId, detailsDefaults.countryId),
      stateId: preferCurrent(currentValues.stateId, detailsDefaults.stateId),
      locationId: preferCurrent(
        currentValues.locationId,
        detailsDefaults.locationId
      ),
      city: preferCurrent(currentValues.city, detailsDefaults.city),
      address1: preferCurrent(currentValues.address1, detailsDefaults.address1),
      address2: preferCurrent(currentValues.address2, detailsDefaults.address2),
      email: preferCurrent(currentValues.email, detailsDefaults.email),
      contactNo: preferCurrent(
        currentValues.contactNo,
        detailsDefaults.contactNo
      ),
      panHolderRelationType: preferCurrent(
        currentValues.panHolderRelationType,
        detailsDefaults.panHolderRelationType
      ),
      paidByPanNumber: preferCurrent(
        currentValues.paidByPanNumber,
        detailsDefaults.paidByPanNumber
      ),
      paidByPanHolderName: preferCurrent(
        currentValues.paidByPanHolderName,
        detailsDefaults.paidByPanHolderName
      ),
      paidByPanDob: preferCurrent(
        currentValues.paidByPanDob,
        detailsDefaults.paidByPanDob
      ),
      gstNumber: preferCurrent(
        currentValues.gstNumber,
        detailsDefaults.gstNumber
      ),
      gstStateId: preferCurrent(
        currentValues.gstStateId,
        detailsDefaults.gstStateId
      ),
      isPep: preferCurrent(currentValues.isPep, detailsDefaults.isPep),
      arrivalDate: preferCurrent(
        currentValues.arrivalDate,
        detailsDefaults.arrivalDate
      ),
      travelCountryId: preferCurrent(currentValues.travelCountryId, ''),
      travelAirlineId: preferCurrent(currentValues.travelAirlineId, ''),
      travelTicketNo: preferCurrent(currentValues.travelTicketNo, ''),
      travelRoute: preferCurrent(currentValues.travelRoute, ''),
      travelDepartureDate: preferCurrent(currentValues.travelDepartureDate, ''),
      travelNoOfDays: preferCurrent(currentValues.travelNoOfDays, ''),
      travelNoOfPax: preferCurrent(currentValues.travelNoOfPax, ''),
      travelPnr: preferCurrent(currentValues.travelPnr, ''),
    });

    if (entityType === PassengerEntityTypeEnum.CORPORATE) {
      form.setValue(
        'panNumber',
        preferCurrent(currentValues.panNumber, amlDefaults.panNumber),
        {
          shouldDirty: false,
          shouldTouch: false,
          shouldValidate: false,
        }
      );
      form.setValue(
        'panHolderName',
        preferCurrent(currentValues.panHolderName, amlDefaults.panHolderName),
        {
          shouldDirty: false,
          shouldTouch: false,
          shouldValidate: false,
        }
      );
      form.setValue(
        'panDob',
        preferCurrent(currentValues.panDob, amlDefaults.panDob),
        {
          shouldDirty: false,
          shouldTouch: false,
          shouldValidate: false,
        }
      );
    }

    syncIndiaCountry();
  }, [entityType, form, selectedPartyProfile, syncIndiaCountry]);

  const verifyIdentity = useCallback(
    async (
      mode: VerificationMode,
      shouldFocus = false,
      notifyOnSuccess = false,
      validateFields = true
    ) => {
      const runId = ++verificationRunIdRef.current;
      const currentValues = form.getValues() as IPurchaseFormValues;
      const fieldsToValidate = getVerificationFields(mode);

      setVerificationStatus('checking');
      setVerificationMessage(null);

      if (validateFields) {
        const schemaValid = await form.trigger(fieldsToValidate as never, {
          shouldFocus,
        });
        if (runId !== verificationRunIdRef.current) {
          return false;
        }

        if (!schemaValid) {
          setVerificationStatus('invalid');
          setVerificationMessage(
            'Please complete the required fields before verifying.'
          );
          return false;
        }
      }

      const transactionDate = String(
        form.getValues('transactionDate') ?? ''
      ).trim();

      if (mode === 'passport') {
        if (
          !isPassportExpiryValidForTransactionDate(
            currentValues.passportExpiryDate,
            transactionDate
          )
        ) {
          setVerificationStatus('invalid');
          setVerificationMessage(
            'Passport expiry date must be more than 3 months after the transaction date'
          );
          return false;
        }

        const arrivalDate = String(form.getValues('arrivalDate') ?? '');
        const arrivalError = getPassengerArrivalDateOrderError(
          arrivalDate,
          transactionDate
        );
        if (arrivalError) {
          form.setError('arrivalDate', {
            type: 'manual',
            message: arrivalError,
          });
          setVerificationStatus('invalid');
          setVerificationMessage(arrivalError);
          return false;
        }

        if (
          form.getFieldState('arrivalDate').error?.message ===
          PASSENGER_IDENTITY_TEXT.arrivalDateAfterTransactionDate
        ) {
          form.clearErrors('arrivalDate');
        }
      }

      try {
        const verificationResult =
          mode === 'pan'
            ? await verifyPan({
                entityType: (currentValues.entityType ||
                  entityType) as PassengerEntityType,
                nationalityType: (currentValues.nationalityType ||
                  PassengerNationalityTypeEnum.INDIAN) as PassengerNationalityType,
                panNumber: currentValues.panNumber,
                panHolderName: currentValues.panHolderName,
                panDob: currentValues.panDob,
              } satisfies IPassengerPanVerificationRequest)
            : await verifyPassport({
                nationalityType: (currentValues.nationalityType ||
                  PassengerNationalityTypeEnum.NRI) as PassengerNationalityType,
                passportNumber: currentValues.passportNumber,
                passportPassengerName: currentValues.passportPassengerName,
                passportIssueAt: currentValues.passportIssueAt,
                passportIssueDate: currentValues.passportIssueDate,
                passportExpiryDate: currentValues.passportExpiryDate,
                arrivalDate: String(form.getValues('arrivalDate') ?? ''),
                transactionDate: transactionDate || undefined,
                isIndianNationality: false,
              } satisfies IPassengerPassportVerificationRequest);

        if (runId !== verificationRunIdRef.current) {
          return false;
        }

        if (!verificationResult.verified) {
          const message = verificationResult.message || 'Verification failed.';
          if (
            message === PASSENGER_IDENTITY_TEXT.arrivalDateAfterTransactionDate
          ) {
            form.setError('arrivalDate', {
              type: 'manual',
              message,
            });
          }
          setVerificationStatus('invalid');
          setVerificationMessage(message);
          return false;
        }

        if (
          form.getFieldState('arrivalDate').error?.message ===
          PASSENGER_IDENTITY_TEXT.arrivalDateAfterTransactionDate
        ) {
          form.clearErrors('arrivalDate');
        }

        if (mode === 'pan') {
          setVerifiedPanSnapshot(getPanSnapshot(currentValues));
        } else {
          setVerifiedPassportSnapshot(
            getPassportSnapshot({
              ...currentValues,
              arrivalDate: String(form.getValues('arrivalDate') ?? ''),
            })
          );
        }
        setVerificationStatus('valid');
        setVerificationMessage(
          verificationResult.message ||
            'Passenger AML details verified successfully'
        );

        if (notifyOnSuccess) {
          const identityLookup = await lookupIdentity({
            panNumber: currentValues.panNumber || undefined,
            passportNumber: currentValues.passportNumber || undefined,
          });
          form.setValue(
            'passengerId',
            identityLookup.passenger?.id
              ? String(identityLookup.passenger.id)
              : '',
            {
              shouldDirty: false,
              shouldTouch: false,
              shouldValidate: false,
            }
          );
          onVerified({
            entityType: (currentValues.entityType ||
              entityType) as PassengerEntityType,
            isIndianNationality:
              (currentValues.nationalityType ||
                PassengerNationalityTypeEnum.INDIAN) ===
              PassengerNationalityTypeEnum.INDIAN,
            panNumber: currentValues.panNumber || '',
            panHolderName: currentValues.panHolderName || '',
            panDob: currentValues.panDob || '',
            passportPassengerName: currentValues.passportPassengerName || '',
            passportNumber: currentValues.passportNumber || '',
            passportIssueAt: currentValues.passportIssueAt || '',
            passportIssueDate: currentValues.passportIssueDate || '',
            passportExpiryDate: currentValues.passportExpiryDate || '',
          });
        }
        return true;
      } catch (error) {
        if (runId !== verificationRunIdRef.current) {
          return false;
        }

        setVerificationStatus('invalid');
        setVerificationMessage(
          error instanceof Error
            ? error.message
            : 'Unable to verify passenger details.'
        );
        return false;
      }
    },
    [
      entityType,
      form,
      lookupIdentity,
      onVerified,
      verifyPan,
      verifyPassport,
    ]
  );

  const verifyIdentityOnBlur = useCallback(
    async (mode: VerificationMode) => {
      if (passportAutoFillInProgressRef.current) {
        return false;
      }

      if (verificationStatus === 'checking') {
        return false;
      }

      const currentValues = form.getValues() as IPurchaseFormValues;
      if (mode === 'pan' && !hasCompletePanValues(currentValues)) {
        return false;
      }
      if (mode === 'passport' && !hasCompletePassportValues(currentValues)) {
        return false;
      }

      const currentSnapshot = getVerificationSnapshot(currentValues, mode);
      const verifiedSnapshot =
        mode === 'pan' ? verifiedPanSnapshot : verifiedPassportSnapshot;
      if (
        verificationStatus === 'valid' &&
        isSameSnapshot(verifiedSnapshot, currentSnapshot)
      ) {
        return true;
      }

      return verifyIdentity(mode, false, false, false);
    },
    [
      form,
      verifiedPanSnapshot,
      verifiedPassportSnapshot,
      verifyIdentity,
      verificationStatus,
    ]
  );

  useEffect(() => {
    if (!open) {
      hasInitializedRef.current = false;
      lastAutoVerifiedKeyRef.current = null;
      return;
    }

    if (isCorporate && selectedPartyProfileLoading) {
      return;
    }

    if (passengerInfoCaptured) {
      return;
    }

    if (!hasInitializedRef.current) {
      hasInitializedRef.current = true;
      initializeValues();
      clearVerificationState();
      lastAutoVerifiedKeyRef.current = null;
    }
  }, [
    clearVerificationState,
    entityType,
    initializeValues,
    isCorporate,
    open,
    selectedPartyProfile?.id,
    selectedPartyProfileLoading,
    passengerInfoCaptured,
  ]);

  const currentStep: PassengerModalStep =
    readOnly || passengerInfoCaptured ? 'details' : internalStep;
  const reopenedCapturedSession =
    passengerInfoCaptured && currentStep === 'details';

  const currentPanSnapshot = useMemo(
    () => ({
      panNumber: watchedPanValues[0] ?? '',
      panHolderName: watchedPanValues[1] ?? '',
      panDob: watchedPanValues[2] ?? '',
    }),
    [watchedPanValues]
  );
  const currentPassportSnapshot = useMemo(
    () => ({
      passportPassengerName: watchedPassportValues[0] ?? '',
      passportNumber: watchedPassportValues[1] ?? '',
      passportIssueAt: watchedPassportValues[2] ?? '',
      passportIssueDate: watchedPassportValues[3] ?? '',
      passportExpiryDate: watchedPassportValues[4] ?? '',
      arrivalDate: watchedPassportValues[5] ?? '',
    }),
    [watchedPassportValues]
  );
  const identityAutoVerifyKey = useMemo(() => {
    const snapshot =
      verificationMode === 'pan'
        ? currentPanSnapshot
        : currentPassportSnapshot;
    return `${verificationMode}:${JSON.stringify(snapshot)}`;
  }, [currentPanSnapshot, currentPassportSnapshot, verificationMode]);
  const debouncedIdentityAutoVerifyKey = useDebounce(identityAutoVerifyKey);
  const hasCompleteIdentityValues =
    verificationMode === 'pan'
      ? hasCompletePanValues({
          ...currentPanSnapshot,
        } as IPurchaseFormValues)
      : hasCompletePassportValues({
          ...currentPassportSnapshot,
        } as IPurchaseFormValues);
  const isIdentityAutoVerifyPending =
    open &&
    !readOnly &&
    hasCompleteIdentityValues &&
    identityAutoVerifyKey !== debouncedIdentityAutoVerifyKey;
  const panVerificationChanged =
    verificationStatus === 'valid' &&
    Boolean(verifiedPanSnapshot) &&
    !isSameSnapshot(verifiedPanSnapshot, currentPanSnapshot);
  const passportVerificationChanged =
    verificationStatus === 'valid' &&
    Boolean(verifiedPassportSnapshot) &&
    !isSameSnapshot(verifiedPassportSnapshot, currentPassportSnapshot);
  const verificationIsStale =
    panVerificationChanged || passportVerificationChanged;
  const displayedVerificationStatus: 'idle' | 'checking' | 'valid' | 'invalid' =
    reopenedCapturedSession && !verificationIsStale
      ? 'valid'
      : verificationIsStale || isIdentityAutoVerifyPending
        ? 'checking'
        : verificationStatus;
  const displayedVerificationMessage =
    reopenedCapturedSession && !verificationIsStale
      ? 'Passenger details already captured. Review or edit as needed.'
      : verificationIsStale || isIdentityAutoVerifyPending
        ? panVerificationChanged
          ? 'PAN details changed. Re-checking verification...'
          : passportVerificationChanged
            ? 'Passport details changed. Re-checking verification...'
            : 'Re-checking passenger verification...'
        : verificationMessage;
  // Keep Done/Next available after a verified edit; Done also re-validates.
  const canProceedDetailsStep =
    reopenedCapturedSession || verificationStatus === 'valid';
  const canProceedVerificationStep =
    verificationMode === 'pan'
      ? canProceedDetailsStep
      : Boolean(
          watchedNationalityType &&
          watchedNationalityType !== PassengerNationalityTypeEnum.INDIAN &&
          String(watchedCountryId ?? '').trim()
        );
  const isDetailsSubmitting =
    isVerifyingPan ||
    isVerifyingPassport ||
    isLookingUpIdentity ||
    isLookingUpPassport;

  useEffect(() => {
    if (!open || readOnly) {
      return;
    }

    if (passportAutoFillInProgressRef.current) {
      return;
    }

    if (verificationStatus === 'checking') {
      return;
    }

    if (identityAutoVerifyKey !== debouncedIdentityAutoVerifyKey) {
      return;
    }

    if (lastAutoVerifiedKeyRef.current === debouncedIdentityAutoVerifyKey) {
      return;
    }

    const currentValues = form.getValues() as IPurchaseFormValues;
    const hasRequiredValues =
      verificationMode === 'pan'
        ? hasCompletePanValues(currentValues)
        : hasCompletePassportValues(currentValues);

    if (!hasRequiredValues) {
      lastAutoVerifiedKeyRef.current = debouncedIdentityAutoVerifyKey;
      return;
    }

    const currentSnapshot = getVerificationSnapshot(
      currentValues,
      verificationMode
    );
    const verifiedSnapshot =
      verificationMode === 'pan'
        ? verifiedPanSnapshot
        : verifiedPassportSnapshot;

    if (
      verificationStatus === 'valid' &&
      isSameSnapshot(verifiedSnapshot, currentSnapshot)
    ) {
      lastAutoVerifiedKeyRef.current = debouncedIdentityAutoVerifyKey;
      return;
    }

    const scheduledKey = debouncedIdentityAutoVerifyKey;
    const timeoutId = window.setTimeout(() => {
      if (lastAutoVerifiedKeyRef.current === scheduledKey) {
        return;
      }
      lastAutoVerifiedKeyRef.current = scheduledKey;
      void verifyIdentity(verificationMode, false, false, false);
    }, 0);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [
    debouncedIdentityAutoVerifyKey,
    form,
    identityAutoVerifyKey,
    open,
    readOnly,
    verificationMode,
    verificationStatus,
    verifiedPanSnapshot,
    verifiedPassportSnapshot,
    verifyIdentity,
  ]);
  const detailsBlockingMessage =
    displayedVerificationStatus === 'invalid'
      ? displayedVerificationMessage
      : lookupIdentityError
        ? lookupIdentityError.message || PASSENGER_IDENTITY_LOOKUP_ERROR
        : null;
  const visibleDetailsMessage =
    detailsBlockingMessage || detailsValidationMessage;

  const handleArrivalDateChange = useCallback(
    (nextArrivalDate: string) => {
      setDetailsValidationMessage(null);
      const transactionDate = String(form.getValues('transactionDate') ?? '');
      const arrivalError = getPassengerArrivalDateOrderError(
        nextArrivalDate,
        transactionDate
      );

      if (arrivalError) {
        verificationRunIdRef.current += 1;
        form.setError('arrivalDate', {
          type: 'manual',
          message: arrivalError,
        });
        setVerificationStatus('invalid');
        setVerificationMessage(arrivalError);
        return;
      }

      if (
        form.getFieldState('arrivalDate').error?.message ===
        PASSENGER_IDENTITY_TEXT.arrivalDateAfterTransactionDate
      ) {
        form.clearErrors('arrivalDate');
      }

      if (
        verificationMessage ===
        PASSENGER_IDENTITY_TEXT.arrivalDateAfterTransactionDate
      ) {
        setVerificationMessage(null);
        if (verificationStatus === 'invalid') {
          const currentValues = form.getValues() as IPurchaseFormValues;
          const panStillValid =
            verificationMode === 'pan' &&
            isSameSnapshot(verifiedPanSnapshot, getPanSnapshot(currentValues));
          const passportStillValid =
            verificationMode === 'passport' &&
            isSameSnapshot(
              verifiedPassportSnapshot,
              getPassportSnapshot({
                ...currentValues,
                arrivalDate: nextArrivalDate,
              })
            );
          setVerificationStatus(
            panStillValid || passportStillValid ? 'valid' : 'idle'
          );
        }
      }

      const currentValues = {
        ...(form.getValues() as IPurchaseFormValues),
        arrivalDate: nextArrivalDate,
      };

      if (!hasCompletePassportValues(currentValues)) {
        return;
      }

      if (
        verificationStatus === 'valid' &&
        isSameSnapshot(
          verifiedPassportSnapshot,
          getPassportSnapshot(currentValues)
        )
      ) {
        return;
      }

      void verifyIdentity('passport', false, false, false);
    },
    [
      form,
      verificationMessage,
      verificationMode,
      verificationStatus,
      verifiedPanSnapshot,
      verifiedPassportSnapshot,
      verifyIdentity,
    ]
  );

  const handleDepartureDateChange = useCallback(
    (nextDepartureDate: string) => {
      setDetailsValidationMessage(null);
      const currentValues = form.getValues() as IPurchaseFormValues;
      const departureError = getPassengerDepartureDateOrderError(
        nextDepartureDate,
        currentValues.transactionDate,
        currentValues.transactionType
      );

      if (departureError) {
        form.setError('travelDepartureDate', {
          type: 'manual',
          message: departureError,
        });
        setDetailsValidationMessage(departureError);
        return;
      }

      if (
        form.getFieldState('travelDepartureDate').error?.message ===
        PASSENGER_IDENTITY_TEXT.departureDateBeforeTransactionDate
      ) {
        form.clearErrors('travelDepartureDate');
      }
    },
    [form]
  );

  const handleNationalityChange = useCallback(
    (value: string | null) => {
      form.setValue('passengerInfoCaptured', false, {
        shouldDirty: true,
        shouldTouch: true,
        shouldValidate: false,
      });
      clearVerificationState();

      if (value === PassengerNationalityTypeEnum.INDIAN) {
        syncIndiaCountry();
      }
    },
    [clearVerificationState, form, syncIndiaCountry]
  );

  const handlePassportNumberBlur = useCallback(async () => {
    const passportNumber = String(
      form.getValues('passportNumber') ?? ''
    ).trim();

    if (!passportNumber) {
      return;
    }

    const passportFormatError =
      getPassengerPassportNumberFormatError(passportNumber);
    if (passportFormatError) {
      form.setError('passportNumber', {
        type: 'manual',
        message: passportFormatError,
      });
      return;
    }

    if (/test/i.test(passportNumber)) {
      setVerificationStatus('invalid');
      setVerificationMessage(
        'Verification failed. Please review the entered details.'
      );
      return;
    }

    try {
      passportAutoFillInProgressRef.current = true;
      setVerificationStatus('checking');
      setVerificationMessage('Loading passenger details...');
      const lookupResult = await lookupPassport({ passportNumber });

      if (lookupResult.found && lookupResult.passenger) {
        applyPassengerLookupSnapshot(lookupResult.passenger, {
          excludePanIdentityFields: true,
        });
        setVerificationStatus('valid');
        setVerificationMessage(
          'Passenger details loaded successfully. You can continue.'
        );
        return;
      }

      setVerificationStatus('valid');
      setVerificationMessage('Passport lookup not found. You can continue.');
    } catch (error) {
      console.warn(
        '[PassengerAmlVerificationModal] passport lookup failed',
        error
      );
      setVerificationStatus('valid');
      setVerificationMessage(
        'Passport lookup is unavailable right now. You can continue.'
      );
    } finally {
      window.setTimeout(() => {
        passportAutoFillInProgressRef.current = false;
      }, 300);
    }
  }, [applyPassengerLookupSnapshot, form, lookupPassport]);

  const handleModalOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        verificationRunIdRef.current += 1;
        setInternalStep('verification');
        resetIdentityLookup();
        clearVerificationState();
      }

      onOpenChange(nextOpen);
    },
    [clearVerificationState, onOpenChange, resetIdentityLookup]
  );

  const handleVerification = () => {
    if (canProceedVerificationStep) {
      setInternalStep('details');
    }
  };

  const handleDetailsDone = async () => {
    if (readOnly) {
      handleModalOpenChange(false);
      return;
    }

    if (isDetailsSubmitting) {
      return;
    }

    setDetailsValidationMessage(null);

    const currentValues = form.getValues() as IPurchaseFormValues;
    const formatsValid = applyPassengerDetailsFormatErrors(
      currentValues,
      (field, error) => {
        form.setError(field as never, error as never);
      }
    );

    if (!formatsValid) {
      setDetailsValidationMessage(
        getFirstFormErrorMessage(form.formState.errors) ||
          'Please review the highlighted passenger details.'
      );
      if (getPassengerPanNumberFormatError(currentValues.panNumber)) {
        form.setFocus('panNumber');
      } else if (
        getPassengerPanNumberFormatError(currentValues.paidByPanNumber)
      ) {
        form.setFocus('paidByPanNumber');
      } else if (
        getPassengerPassportNumberFormatError(currentValues.passportNumber)
      ) {
        form.setFocus('passportNumber');
      } else if (
        isPassengerTravelTicketFieldVisible(currentValues) &&
        getTravelTicketNumberFormatError(currentValues.travelTicketNo)
      ) {
        form.setFocus('travelTicketNo');
      } else {
        const invalidDocumentIndex = (currentValues.otherDocuments ?? []).findIndex(
          document =>
            Boolean(
              getPassengerOtherDocumentNumberFormatError(
                document?.documentType,
                document?.documentNumber
              )
            )
        );

        if (invalidDocumentIndex >= 0) {
          form.setFocus(
            `otherDocuments.${invalidDocumentIndex}.documentNumber` as never
          );
        }
      }

      return;
    }

    const transactionDatesValid = applyPassengerTransactionDateOrderErrors(
      currentValues,
      (field, error) => {
        form.setError(field as never, error as never);
      }
    );

    if (!transactionDatesValid) {
      const arrivalError = getPassengerArrivalDateOrderError(
        currentValues.arrivalDate,
        currentValues.transactionDate
      );
      const departureError = getPassengerDepartureDateOrderError(
        currentValues.travelDepartureDate,
        currentValues.transactionDate,
        currentValues.transactionType
      );
      setDetailsValidationMessage(
        arrivalError ||
          departureError ||
          'Please review the highlighted passenger details.'
      );
      if (arrivalError) {
        form.setFocus('arrivalDate');
      } else if (departureError) {
        form.setFocus('travelDepartureDate');
      }
      return;
    }

    const detailsValidationFields = getDetailsFieldNames();
    const isValid = await form.trigger(detailsValidationFields as never, {
      shouldFocus: true,
    });

    if (!isValid) {
      setDetailsValidationMessage(
        getFirstFormErrorMessage(form.formState.errors) ||
          'Please review the highlighted passenger details.'
      );
      console.warn(
        '[PassengerAmlVerificationModal] details validation failed',
        {
          errors: form.formState.errors,
          values: form.getValues(),
          requiredFields: getDetailsFieldNames(),
        }
      );
      return;
    }

    form.clearErrors('otherDocuments' as never);
    resetIdentityLookup();

    if (
      hasCompletePanValues(currentValues) &&
      !isSameSnapshot(verifiedPanSnapshot, getPanSnapshot(currentValues))
    ) {
      const reverifiedPan = await verifyIdentity('pan', true, false, true);
      if (!reverifiedPan) {
        return;
      }
    }

    if (
      hasCompletePassportValues(currentValues) &&
      !isSameSnapshot(
        verifiedPassportSnapshot,
        getPassportSnapshot(currentValues)
      )
    ) {
      const reverifiedPassport = await verifyIdentity(
        'passport',
        true,
        false,
        true
      );
      if (!reverifiedPassport) {
        return;
      }
    }

    try {
      const identityLookup = await lookupIdentity({
        panNumber: currentValues.panNumber || undefined,
        passportNumber: currentValues.passportNumber || undefined,
      });

      form.setValue(
        'passengerId',
        identityLookup.passenger?.id ? String(identityLookup.passenger.id) : '',
        {
          shouldDirty: false,
          shouldTouch: false,
          shouldValidate: false,
        }
      );
      form.setValue('passengerInfoCaptured', true, {
        shouldDirty: true,
        shouldTouch: true,
        shouldValidate: false,
      });
      handleModalOpenChange(false);
    } catch (error) {
      const message =
        error instanceof Error && error.message.trim()
          ? error.message.trim()
          : PASSENGER_IDENTITY_LOOKUP_ERROR;
      setDetailsValidationMessage(message);
      return;
    }
  };

  const verificationFooter = (
    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
      <Button
        type="button"
        variant="outline"
        onClick={() => handleModalOpenChange(false)}
      >
        Cancel
      </Button>
      <Button type="button" onClick={handleVerification} disabled={!canProceedVerificationStep}>
        Next
      </Button>
    </div>
  );

  const viewOnlyFooter = (
    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
      <Button
        type="button"
        variant="outline"
        onClick={() => handleModalOpenChange(false)}
      >
        {PASSENGER_IDENTITY_TEXT.viewOnlyClose}
      </Button>
    </div>
  );

  const detailsFooter = (
    <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
      {!passengerInfoCaptured ? (
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            resetIdentityLookup();
            setInternalStep('verification');
          }}
          disabled={isDetailsSubmitting}
        >
          Back
        </Button>
      ) : null}
      <Button
        type="button"
        onClick={() => void handleDetailsDone()}
        disabled={!canProceedDetailsStep}
        loading={isDetailsSubmitting}
      >
        Done
      </Button>
    </div>
  );

  return (
    <Modal
      open={open}
      onOpenChange={handleModalOpenChange}
      title={
        readOnly
          ? 'Passenger Details'
          : currentStep === 'verification'
            ? 'AML Verification'
            : 'Passenger Details'
      }
      description={
        readOnly
          ? PASSENGER_IDENTITY_TEXT.viewOnlyDescription
          : currentStep === 'verification'
            ? 'Verify identity details before moving to the passenger information step.'
            : 'Capture the passenger details that will be stored on the transaction.'
      }
      size="2xl"
      dismissible={!isDetailsSubmitting && !tourPassengerDialogOpen}
      footer={
        readOnly
          ? viewOnlyFooter
          : currentStep === 'verification'
            ? verificationFooter
            : detailsFooter
      }
    >
      {currentStep === 'verification' ? (
        isCorporate && selectedPartyProfileLoading ? (
          <div className="rounded-xl border border-border-primary bg-surface-secondary px-4 py-10">
            <div className="flex flex-col items-center justify-center gap-3 text-text-secondary">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary-200 border-t-primary-600" />
              <div className="text-sm font-medium text-text-primary">
                Loading selected party profile...
              </div>
              <div className="text-xs text-text-secondary">
                Please wait while we prefill AML details.
              </div>
            </div>
          </div>
        ) : (
          <PassengerAmlVerificationStepForm
            entityType={
              (watchedEntityType || entityType) as PassengerEntityType
            }
            isCorporate={isCorporate}
            selectedPartyProfile={selectedPartyProfile}
            isSelectedPartyProfileLoading={selectedPartyProfileLoading}
            verificationStatus={displayedVerificationStatus}
            verificationMessage={displayedVerificationMessage}
            onPanFieldBlur={() => {
              void verifyIdentityOnBlur(verificationMode);
            }}
            onPassportNumberBlur={() => {
              void handlePassportNumberBlur();
            }}
            onPassportFieldBlur={() => {
              void verifyIdentityOnBlur('passport');
            }}
            onNationalityChange={handleNationalityChange}
          />
        )
      ) : (
        <>
        <fieldset
          disabled={readOnly}
          className={
            isDetailsSubmitting || readOnly
              ? 'pointer-events-none m-0 min-w-0 space-y-4 border-0 p-0 [&_:disabled]:!cursor-default [&_:disabled]:!bg-surface-primary [&_:disabled]:!text-text-primary [&_:disabled]:!opacity-100'
              : 'm-0 min-w-0 space-y-4 border-0 p-0'
          }
          onMouseDownCapture={event => {
            if (!readOnly) {
              return;
            }
            event.preventDefault();
            event.stopPropagation();
          }}
          onKeyDownCapture={event => {
            if (!readOnly) {
              return;
            }
            event.preventDefault();
            event.stopPropagation();
          }}
          onChangeCapture={event => {
            if (!readOnly) {
              return;
            }
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          {!readOnly && visibleDetailsMessage ? (
            <div className="rounded-sm border border-error-200 bg-error-50 px-4 py-3 text-xs text-error-700">
              <span className="font-medium">{visibleDetailsMessage}</span>
            </div>
          ) : null}
          <PassengerAmlDetailsStepForm
            entityType={
              (watchedEntityType || entityType) as PassengerEntityType
            }
            showPanRelation={verificationMode === 'pan'}
            readOnly={readOnly}
            onPanFieldBlur={
              readOnly
                ? undefined
                : () => {
                    void verifyIdentityOnBlur('pan');
                  }
            }
            onPassportNumberBlur={
              readOnly
                ? undefined
                : () => {
                    void handlePassportNumberBlur();
                  }
            }
            onPassportFieldBlur={
              readOnly
                ? undefined
                : () => {
                    void verifyIdentityOnBlur('passport');
                  }
            }
            onArrivalDateChange={readOnly ? undefined : handleArrivalDateChange}
            onDepartureDateChange={
              readOnly ? undefined : handleDepartureDateChange
            }
            onNationalityChange={readOnly ? undefined : handleNationalityChange}
            onDocumentChange={
              readOnly
                ? undefined
                : () => {
                    form.clearErrors('otherDocuments' as never);
                  }
            }
          />
        </fieldset>
        {showTourPassenger ? (
          <div className="mt-4 space-y-2">
            <span className="relative inline-flex">
              <Button
                type="button"
                onClick={() => onOpenTourPassengers?.()}
              >
                {TOUR_PASSENGER_TEXT.button}
              </Button>
              {tourPassengerCount ? (
                <span className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-semibold text-white">
                  {tourPassengerCount}
                </span>
              ) : null}
            </span>
            <p className="text-sm text-text-secondary">
              {tourPassengerSummary}
            </p>
          </div>
        ) : null}
        </>
      )}
    </Modal>
  );
};

export default PassengerAmlVerificationModal;
