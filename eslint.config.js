export default [
  {
    files: ["**/*.js"],
    languageOptions: { ecmaVersion: "latest", sourceType: "module" },
    rules: {
      "no-dupe-keys": "error",
      "no-dupe-args": "error",
      "no-duplicate-case": "error",
      "no-unreachable": "error",
      "no-eval": "error",
      "no-new-func": "error",
      "no-self-assign": "error",
      "valid-typeof": "error",
    },
  },
];
