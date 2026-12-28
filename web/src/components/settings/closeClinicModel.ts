/** As the API compares it: spaces around and between words, and case, do not count. */
export const sameClinicName = (typed: string, name: string) => {
  const plain = (value: string) => value.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
  return plain(typed) === plain(name);
};
