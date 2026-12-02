export const TRANSACTION_PAYMENT_TEXT = {
  settlementSource: 'Settlement Source',
  paymentMode: 'Payment Mode',
  cashNotAllowed: 'Cash payment is not allowed for this transaction type.',
  normal: 'Normal',
  advance: 'Advance',
  receiptAdvance: 'Receipt Advance',
  paymentAdvance: 'Payment Advance',
  selectAdvance: 'Select available advances',
  loadingAdvances: 'Loading advances...',
  availableCount: (count: number) =>
    `${count} available advance${count === 1 ? '' : 's'}`,
  selectedAdvance: (number: string, amount: string) =>
    `${number} | Available ${amount}`,
  missingAdvanceContext:
    'Select party, enter a valid passenger PAN, and set branch, counter, and date first',
  duplicateAdvance: 'This advance is already selected in this transaction',
  advanceControlAccount: 'Advance Control Account',
  availableAmountForRow: 'Available amount for this row',
  remainingAfterRow: 'Remaining after this row',
  electronicPaymentHint:
    'Cheque details are not required for bank payment modes.',
  electronicNotAllowedForAdvance:
    'Bank payment modes are not allowed for advance settlement',
  bankDate: 'Bank Date',
  dishonor: 'Dishonor',
  reversalNumber: 'Reversal Number',
  reversalRequired: 'Reversal number is required when dishonor is selected',
} as const;

export const SETTLEMENT_SOURCE_OPTIONS = [
  { value: 'NORMAL', label: TRANSACTION_PAYMENT_TEXT.normal },
  { value: 'ADVANCE', label: TRANSACTION_PAYMENT_TEXT.advance },
];
