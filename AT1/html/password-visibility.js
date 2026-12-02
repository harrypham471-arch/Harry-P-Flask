document.querySelectorAll("[data-password-toggle]").forEach((toggle) => {
  const passwordInput = document.getElementById(toggle.getAttribute("aria-controls"));

  if (!(passwordInput instanceof HTMLInputElement)) {
    return;
  }

  toggle.addEventListener("click", () => {
    const showPassword = passwordInput.type === "password";
    passwordInput.type = showPassword ? "text" : "password";
    toggle.setAttribute("aria-pressed", String(showPassword));
    toggle.setAttribute("aria-label", showPassword ? "Hide password" : "Show password");
  });
});
