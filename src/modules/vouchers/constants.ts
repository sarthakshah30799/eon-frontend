import type { VoucherType } from './types';

export const VOUCHER_LABELS: Record<VoucherType, string> = {
  RECEIPT: 'Receipt',
  PAYMENT: 'Payment',
  JOURNAL: 'Journal Voucher',
  DEPOSIT_WITHDRAWAL: 'Deposit / Withdrawal',
  ADVICE: 'Advice of Debit/Credit',
};

export const VOUCHER_LIST_TEXT = {
  description: (label: string) => `Immutable ${label.toLowerCase()} records`,
  add: (label: string) => `Add ${label}`,
  empty: (label: string) => `No ${label.toLowerCase()} records found.`,
  number: 'Number',
  transactionDate: 'Date',
  party: 'Party',
  amount: 'Amount',
  accountMode: 'Account Mode',
  actions: 'Actions',
  view: 'View',
} as const;

export const VOUCHER_FORM_TEXT = {
  panNumber: 'PAN Number',
  panName: 'PAN Name',
  panDob: 'PAN DOB',
  panNumberPlaceholder: 'Enter PAN number',
  panNamePlaceholder: 'Enter name on PAN card',
  panDobPlaceholder: 'Select DOB',
  panVerifyIncomplete:
    'Enter PAN number, name, and DOB, then press Enter to verify.',
  panVerifyChecking: 'Verifying PAN details...',
  panVerifySuccess: 'PAN details verified successfully',
  panVerifyFailed:
    'PAN verification failed. Please review the entered details.',
  paymentMode: 'Payment Mode',
  electronicPaymentHint:
    'Cheque number is not required for bank payment modes.',
  bankDate: 'Bank Date',
  dishonor: 'Dishonor',
  reversalNumber: 'Reversal Number',
  reversalRequired: 'Reversal number is required when dishonor is selected',
} as const;

export const DEPOSIT_WITHDRAWAL_TEXT = {
  depositedIn: 'Deposited in',
  withdrawalFrom: 'Withdrawal from',
  handlingFee: 'Handling fees',
  typeAccount: 'Account',
  feeAccountHint: 'Handling fee control account',
  balanceError:
    'Withdrawal from must equal Deposited in, or Deposited in plus Handling fee.',
  bankRequired:
    'At least one of Deposited in or Withdrawal from must be a Bank Ledger account.',
} as const;

export const OUTSTANDING_BILL_TEXT = {
  titleReceipt: 'Select Outstanding Bills (Receipt)',
  titlePayment: 'Select Outstanding Bills (Payment)',
  titleAdvice: 'Select Outstanding Bills (Advice)',
  description: (count: number, itemTypeLabel: string) =>
    itemTypeLabel
      ? `${count} outstanding bill${count === 1 ? '' : 's'} for ${itemTypeLabel}. Select one or more to settle.`
      : `${count} outstanding bill${count === 1 ? '' : 's'} for this party. Select one or more to settle.`,
  empty: 'No outstanding bills found for this PAN and bill type.',
  missingContext:
    'Select party, PAN, branch, counter, transaction date, and bill type before choosing outstanding bills.',
  searchPlaceholder: 'Search bill number',
  number: 'Bill No',
  date: 'Date',
  passenger: 'Passenger',
  finalAmount: 'Final Amount',
  paidAmount: 'Paid',
  outstanding: 'Outstanding',
  continueLabel: 'Apply Bills',
  cancelLabel: 'Cancel',
  selectedSummary: (count: number, total: string) =>
    `${count} selected | Combined outstanding ${total}`,
  selectAll: 'Select all outstanding bills',
  selectOutstanding: 'Select outstanding',
  settledBill: 'Settled Bill',
} as const;

export const ADVICE_TEXT = {
  honourSave: 'Save',
  destinationBranch: 'Destination Branch',
  sourceBranch: 'Source Branch',
  headerDirection: 'Header Direction',
  honourPreviewNote:
    'Directions below are shown as they will post at the destination branch.',
  pendingHonour: 'Pending honour at destination branch',
} as const;

export const AVAILABLE_ADVANCE_TEXT = {
  titleReceipt: 'Select Receipt Advances',
  titlePayment: 'Select Payment Advances',
  description: (
    count: number,
    accountLabel: string,
    remainingAmount: string
  ) =>
    accountLabel
      ? `${count} available advance${count === 1 ? '' : 's'} against ${accountLabel}. Select one or more to apply against remaining ${remainingAmount}.`
      : `${count} available advance${count === 1 ? '' : 's'} for this party. Select one or more to apply against remaining ${remainingAmount}.`,
  empty:
    'No available advances found for this party, PAN, account, and payment mode.',
  missingContext:
    'Select party, enter a valid passenger PAN, and set branch, counter, and transaction date before choosing an advance.',
  searchPlaceholder: 'Search voucher number or account',
  number: 'Voucher No',
  date: 'Date',
  availableAmount: 'Available Amount',
  account: 'Account',
  chequeNumber: 'Cheque / Ref No',
  continueLabel: 'Apply Advances',
  cancelLabel: 'Cancel',
  selectedSummary: (count: number, total: string) =>
    `${count} selected | Combined available ${total}`,
  selectAll: 'Select all advances',
} as const;

export const VOUCHER_PATHS: Record<VoucherType, string> = {
  RECEIPT: '/receipts',
  PAYMENT: '/payments',
  JOURNAL: '/journal-vouchers',
  DEPOSIT_WITHDRAWAL: '/deposit-withdrawals',
  ADVICE: '/advice-debit-credit',
};

export const VOUCHER_PRINT_TEXT = {
  heading: 'Print Copy',
  originalHint: 'Print the original copy for this saved voucher.',
  duplicateHint: 'Print the duplicate copy for this saved voucher.',
  printCopy: 'Print Copy',
  preparing: 'Preparing Print...',
  printHistory: 'Print history',
  printedByUnknown: 'Unknown user',
  popupBlocked:
    'Unable to open print window. Please allow pop-ups and try again.',
  printed: (label: string) => `${label} sent to printer`,
  printFailed: 'Failed to print voucher copy',
  originalCopy: 'Original Copy',
  duplicateCopy: 'Duplicate Copy',
  receivedFrom: 'Received From',
  paidTo: 'Paid To',
  sumOfAmount: 'The Sum Of Amount',
  paymentDetails: 'Payment Details',
  chequeNumber: 'Cheque No',
  chequeDate: 'Cheque Date',
  drawnOn: 'Drawn On',
  panNumber: 'PAN No',
  accountCode: 'Acc Code',
  account: 'Account',
  docDate: 'Doc Date',
  billNo: 'Bill No',
  subLedger: 'S/L Code',
  particulars: 'Particulars',
  debit: 'Debit',
  credit: 'Credit',
  narration: 'Narration',
  total: 'Total',
  noItems: 'No items',
  branchGst: 'Branch GST',
  rbiLicNo: 'RBI Lic. No',
  companyPan: 'PAN No',
  address: 'Address',
  contact: 'Contact',
  email: 'Email',
  voucherNo: 'Voucher No',
  voucherDate: 'Voucher Date',
  paymentRef: 'Payment Ref',
  date: 'Date',
  companyBranch: 'Company & Branch',
  authorizedSignatory: 'Authorized Signatory',
  depositWithdrawalTitle: 'DEPOSIT/WITHDRAWAL',
  adviceTitle: 'ADVICE OF DEBIT/CREDITS',
  adviceOfDebitCreditNo: 'Advice Of Debit / Credit No',
  purpose: 'Purpose',
  theSumOfAmount: 'the sum of amount',
  branch: 'Branch',
  sellInvNo: 'Sell Inv. No.',
  buyInvNo: 'Buy Inv. No.',
  adviceSubLedger: 'Sub Ledger',
  passengerCompanyName: 'Passenger / Company Name',
  grandTotal: 'Grand Total',
  companyFallback: 'Maraekat Infotech Ltd',
  logoFallback: 'MARAEKAT',
  preparedBy: 'Prepared by',
  checkedBy: 'Checked by',
  approvedBy: 'Approved by',
  signature: 'Signature',
} as const;

export const VoucherLogActionEnum = {
  PRINT: 'PRINT',
} as const;

export const createVoucherIdempotencyKey = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now()}-${Math.random().toString(36).slice(2)}`;
