const CLASS_OPTIONS = [
  ...Array.from({ length: 8 }, (_, i) => `10.${i + 1}`),
  ...Array.from({ length: 8 }, (_, i) => `11.${i + 1}`),
  ...Array.from({ length: 8 }, (_, i) => `12.${i + 1}`),
];

function isValidClass(className) {
  return CLASS_OPTIONS.includes(className);
}

module.exports = {
  CLASS_OPTIONS,
  isValidClass,
};
