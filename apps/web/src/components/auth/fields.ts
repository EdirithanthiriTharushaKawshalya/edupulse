export const emailField = { name: "email", label: "Account email", type: "email", autocomplete: "username" };
export const passwordField = { name: "password", label: "Password", type: "password", autocomplete: "current-password" };
export const passwordFields = [
  { name: "password", label: "New password", type: "password", autocomplete: "new-password" },
  { name: "confirmPassword", label: "Confirm new password", type: "password", autocomplete: "new-password" },
] as const;
