import { useMemo, useState } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui';
import { SelectPartyProfiles } from '@/modules/partyProfiles/components';
import { resolvePassengerDisplayName } from '@/modules/passengers/utils/passengerDisplayName';
import { HighRiskPartyProfileWarningModal } from './HighRiskPartyProfileWarningModal';
import { GstExemptPartyProfileModal } from './GstExemptPartyProfileModal';
import type { PartyProfileType } from '@/modules/partyProfiles/types';
import type {
  IPartyProfileListQuery,
  IPartyProfile,
} from '@/modules/partyProfiles/types';
import type { IPurchaseFormValues } from '../types/purchaseTypes';
import type { PurchasePageType } from '@/pages/purchase/[slug]/purchasePage.enum';
import { isCorporateIndividualPurchasePage } from '@/pages/purchase/[slug]/purchasePage.enum';
import { PassengerEntityTypeEnum } from '@/modules/passengers/types/passengerTypes';
import { TransactionPartyProfileTypeEnum } from '@/modules/transactions/types/transactionTypes';
import {
  formatPurchaseEntityLabel,
  getPurchaseTransactionPartyProfileFilter,
} from '../utils/purchaseUtils';
import { EntityPickerField } from './EntityPickerField';
import { HIGH_RISK_CATEGORY_OPTION_VALUE } from '../constants/purchasePartyProfileConstants';

interface PurchasePartyProfileFieldProps {
  partyProfileTypes: PartyProfileType[];
  purchasePageType?: PurchasePageType | null;
  branchId?: string;
  disabled?: boolean;
  showPassengerAction?: boolean;
  viewPassengerInfo?: boolean;
  onAddPassengerInfo?: () => void;
}

export const PurchasePartyProfileField = ({
  partyProfileTypes,
  purchasePageType = null,
  branchId = '',
  disabled = false,
  showPassengerAction = false,
  viewPassengerInfo = false,
  onAddPassengerInfo,
}: PurchasePartyProfileFieldProps) => {
  const form = useFormContext<IPurchaseFormValues>();
  const [open, setOpen] = useState(false);
  const [warningModalOpen, setWarningModalOpen] = useState(false);
  const [gstExemptModalOpen, setGstExemptModalOpen] = useState(false);
  const [selectedProfileForWarning, setSelectedProfileForWarning] =
    useState<IPartyProfile | null>(null);

  const resolvedBranchId = branchId.trim();
  const isBranchMissing = !resolvedBranchId;
  const isPickerDisabled = disabled || isBranchMissing;

  const partyProfileCode = form.watch('partyProfileCode');
  const partyProfileName = form.watch('partyProfileName');
  const partyProfileId = useWatch({
    control: form.control,
    name: 'partyProfileId',
  });
  const entityType = useWatch({
    control: form.control,
    name: 'entityType',
  });
  const passengerInfoCaptured = useWatch({
    control: form.control,
    name: 'passengerInfoCaptured',
  });
  const nationalityType = useWatch({
    control: form.control,
    name: 'nationalityType',
  });
  const panNumber = useWatch({
    control: form.control,
    name: 'panNumber',
  });
  const panHolderName = useWatch({
    control: form.control,
    name: 'panHolderName',
  });
  const passportPassengerName = useWatch({
    control: form.control,
    name: 'passportPassengerName',
  });
  const passportNumber = useWatch({
    control: form.control,
    name: 'passportNumber',
  });
  const passportIssueAt = useWatch({
    control: form.control,
    name: 'passportIssueAt',
  });
  const passportIssueDate = useWatch({
    control: form.control,
    name: 'passportIssueDate',
  });
  const passportExpiryDate = useWatch({
    control: form.control,
    name: 'passportExpiryDate',
  });
  const panDob = useWatch({
    control: form.control,
    name: 'panDob',
  });
  const paidByPanHolderName = useWatch({
    control: form.control,
    name: 'paidByPanHolderName',
  });
  const transactionType = useWatch({
    control: form.control,
    name: 'transactionType',
  });
  const transactionPartyProfileType = useWatch({
    control: form.control,
    name: 'transactionPartyProfileType',
  });
  const profileQueryParams = {
    ...getPurchaseTransactionPartyProfileFilter(
      transactionType,
      purchasePageType,
      transactionPartyProfileType
    ),
    activeOnly: true,
    ...(resolvedBranchId ? { branchId: resolvedBranchId } : {}),
  } satisfies Pick<
    IPartyProfileListQuery,
    'sale' | 'purchase' | 'activeOnly' | 'isIndividual' | 'branchId'
  >;

  const isCombinedPartyProfilePage =
    isCorporateIndividualPurchasePage(purchasePageType);
  const canReviewCapturedPassenger =
    viewPassengerInfo && Boolean(passengerInfoCaptured);
  const isPassengerActionDisabled = canReviewCapturedPassenger
    ? false
    : isPickerDisabled ||
      !partyProfileId ||
      !entityType ||
      (isCombinedPartyProfilePage && !transactionPartyProfileType);

  const partyProfileDisplayValue = useMemo(() => {
    if (disabled && passengerInfoCaptured) {
      const resolvedName = resolvePassengerDisplayName({
        passportPassengerName,
        passportNumber,
        passportIssueAt,
        passportIssueDate,
        passportExpiryDate,
        panHolderName,
        panNumber,
        panDob,
        paidByPanHolderName,
        partyProfileName,
      });

      return formatPurchaseEntityLabel(
        partyProfileCode,
        resolvedName || partyProfileName
      );
    }

    return formatPurchaseEntityLabel(partyProfileCode, partyProfileName);
  }, [
    disabled,
    passengerInfoCaptured,
    partyProfileCode,
    partyProfileName,
    passportPassengerName,
    passportNumber,
    passportIssueAt,
    passportIssueDate,
    passportExpiryDate,
    panHolderName,
    panNumber,
    panDob,
    paidByPanHolderName,
  ]);

  const proceedWithProfileSelection = (selectedProfile: IPartyProfile) => {
    form.setValue('partyProfileId', selectedProfile.id, {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: true,
    });
    form.setValue('partyProfileCode', selectedProfile.code, {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: false,
    });
    form.setValue('partyProfileName', selectedProfile.name, {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: false,
    });
    form.setValue('partyProfileEmail', selectedProfile.email || '', {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: false,
    });
    form.setValue('partyProfilePhoneNo', selectedProfile.phoneNo || '', {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: false,
    });
    form.setValue('partyProfileAddress1', selectedProfile.address1 || '', {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: false,
    });
    form.setValue('partyProfileAddress2', selectedProfile.address2 || '', {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: false,
    });
    form.setValue('partyProfileAddress3', selectedProfile.address3 || '', {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: false,
    });
    form.setValue('partyProfileCity', selectedProfile.city || '', {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: false,
    });
    form.setValue('partyProfilePinCode', selectedProfile.pinCode || '', {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: false,
    });
    form.setValue('partyProfilePanNo', selectedProfile.panNo || '', {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: false,
    });
    form.setValue('partyProfileGstNo', selectedProfile.gstNo || '', {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: false,
    });
    form.setValue(
      'partyProfileGstStateName',
      selectedProfile.gstStateName || '',
      {
        shouldDirty: true,
        shouldTouch: true,
        shouldValidate: false,
      }
    );
    form.setValue('partyProfileStateName', selectedProfile.stateName || '', {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: false,
    });
    form.setValue(
      'partyProfileContactName',
      selectedProfile.contactName || '',
      {
        shouldDirty: true,
        shouldTouch: true,
        shouldValidate: false,
      }
    );
    form.setValue('partyProfileApplyTax', selectedProfile.applyTax, {
      shouldDirty: true,
      shouldTouch: true,
      shouldValidate: false,
    });
    setOpen(false);

    if (
      transactionPartyProfileType ===
        TransactionPartyProfileTypeEnum.CORPORATE &&
      selectedProfile.gstExempt
    ) {
      setGstExemptModalOpen(true);
    }
  };

  const handleWarningProceed = () => {
    if (selectedProfileForWarning) {
      proceedWithProfileSelection(selectedProfileForWarning);
    }
    setWarningModalOpen(false);
    setSelectedProfileForWarning(null);
  };

  const handleWarningCancel = () => {
    setWarningModalOpen(false);
    setSelectedProfileForWarning(null);
  };

  const partyProfileError =
    typeof form.formState.errors.partyProfileId?.message === 'string'
      ? form.formState.errors.partyProfileId.message
      : undefined;
  const passengerInfoError =
    typeof form.formState.errors.passengerInfoCaptured?.message === 'string'
      ? form.formState.errors.passengerInfoCaptured.message
      : undefined;

  return (
    <>
      <div className="space-y-2" data-field-name="partyProfileId">
        <EntityPickerField
          label="Party Profile"
          value={partyProfileDisplayValue}
          placeholder="Select party profile"
          onClick={() => {
            if (isPickerDisabled) {
              return;
            }
            setOpen(true);
          }}
          disabled={isPickerDisabled}
          helperText="Choose a party profile for this transaction."
        />
        {partyProfileError ? (
          <p role="alert" className="mt-1 text-sm text-error-600">
            {partyProfileError}
          </p>
        ) : null}

        {showPassengerAction ? (
          <div data-field-name="passengerInfoCaptured">
            <Button
              type="button"
              variant={passengerInfoCaptured ? 'secondary' : 'default'}
              className="w-full shadow-sm transition-transform duration-200 hover:-translate-y-0.5"
              disabled={isPassengerActionDisabled}
              onClick={() => {
                onAddPassengerInfo?.();
              }}
            >
              {passengerInfoCaptured ? 'Edit Passenger Info' : 'Passenger Info'}
            </Button>
            {passengerInfoError ? (
              <p role="alert" className="mt-1 text-sm text-error-600">
                {passengerInfoError}
              </p>
            ) : null}
          </div>
        ) : null}

        {passengerInfoCaptured ? (
          <div className="rounded-sm border border-border-primary bg-surface-secondary px-4 py-3 text-sm text-text-secondary">
            <div className="font-medium text-text-primary">
              Passenger Captured
            </div>
            <div className="mt-1">
              {entityType === PassengerEntityTypeEnum.CORPORATE
                ? 'Corporate passenger'
                : 'Individual passenger'}
            </div>
            <div className="mt-1">
              {nationalityType === 'INDIAN'
                ? `PAN: ${panNumber || '-'}`
                : `Passport: ${passportNumber || '-'}`}
            </div>
            {panHolderName ? (
              <div className="mt-1">PAN Holder Name: {panHolderName}</div>
            ) : null}
            {passportPassengerName ? (
              <div className="mt-1">
                Passport Passenger Name: {passportPassengerName}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <SelectPartyProfiles
        key={`${Array.isArray(partyProfileTypes) ? partyProfileTypes.join(',') : (partyProfileTypes ?? 'all')}-${partyProfileId || 'none'}`}
        open={open && !isBranchMissing}
        types={partyProfileTypes}
        selectable
        multiple={false}
        title="Select Party Profile"
        description="Choose a single party profile for the transaction."
        queryParams={profileQueryParams}
        onContinue={profiles => {
          const selectedProfile = profiles[0];
          if (!selectedProfile) {
            return;
          }

          // Check if the selected profile has high risk category
          if (
            selectedProfile.kycRiskCategory?.value ===
            HIGH_RISK_CATEGORY_OPTION_VALUE
          ) {
            setSelectedProfileForWarning(selectedProfile);
            setWarningModalOpen(true);
            return;
          }

          // If not high risk, proceed with normal flow
          proceedWithProfileSelection(selectedProfile);
        }}
        onClose={() => setOpen(false)}
      />

      <HighRiskPartyProfileWarningModal
        isOpen={warningModalOpen}
        partyProfileName={selectedProfileForWarning?.name || ''}
        onConfirm={handleWarningProceed}
        onCancel={handleWarningCancel}
        onClose={handleWarningCancel}
      />

      <GstExemptPartyProfileModal
        isOpen={gstExemptModalOpen}
        onClose={() => setGstExemptModalOpen(false)}
      />
    </>
  );
};

export default PurchasePartyProfileField;
