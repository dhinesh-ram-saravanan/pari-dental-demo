import { emptyP } from '../src/features/registration/validation.js';
// A complete, valid registration form, for tests to start from.
export const valid = () => ({ ...emptyP(), name: 'Anbu Selvan', sex: 'M', age: '34', address: '12, Main Road, Selaiyur', mobile: '9876543210', complaint: 'Tooth pain', consent: true, sig: true });
