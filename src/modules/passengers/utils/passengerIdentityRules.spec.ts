import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getTtDealLockedIdentityFields } from './passengerIdentityRules';

describe('getTtDealLockedIdentityFields', () => {
  it('leaves all passenger identity fields unlocked when no TT deal is attached', () => {
    const result = getTtDealLockedIdentityFields([
      {
        dealCoverId: '',
        dealCoverSnapshot: null,
      },
    ]);

    assert.deepEqual(result, {
      panNumber: false,
      panHolderName: false,
      panDob: false,
      passportPassengerName: false,
      passportNumber: false,
    });
  });

  it('keeps passportNumber and passportPassengerName editable when TT deal has no passengerPassport', () => {
    const result = getTtDealLockedIdentityFields([
      {
        dealCoverId: '22222222-2222-2222-2222-222222222222',
        dealCoverSnapshot: {
          id: '22222222-2222-2222-2222-222222222222',
          passengerPan: 'ABCDE1234F',
          passengerPanHolder: 'ACME CORP',
          passengerPanDob: '2000-01-01',
          passengerName: 'ACME CORP',
          passengerPassport: null,
        },
      },
    ]);

    assert.deepEqual(result, {
      panNumber: true,
      panHolderName: true,
      panDob: true,
      passportPassengerName: false,
      passportNumber: false,
    });
  });

  it('locks passportNumber and passportPassengerName when TT deal supplies passengerPassport', () => {
    const result = getTtDealLockedIdentityFields([
      {
        dealCoverId: '22222222-2222-2222-2222-222222222222',
        dealCoverSnapshot: {
          id: '22222222-2222-2222-2222-222222222222',
          passengerPassport: 'Z1234567',
          passengerName: 'JOHN DOE',
          passengerPan: '',
        },
      },
    ]);

    assert.deepEqual(result, {
      panNumber: false,
      panHolderName: false,
      panDob: false,
      passportPassengerName: true,
      passportNumber: true,
    });
  });

  it('unlocks all fields when dealCoverId is cleared even if snapshot remains', () => {
    const result = getTtDealLockedIdentityFields([
      {
        dealCoverId: '',
        dealCoverSnapshot: {
          passengerPan: 'ABCDE1234F',
          passengerPassport: 'Z1234567',
        },
      },
    ]);

    assert.deepEqual(result, {
      panNumber: false,
      panHolderName: false,
      panDob: false,
      passportPassengerName: false,
      passportNumber: false,
    });
  });
});
