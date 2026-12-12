const login = document.getElementById("loginScreen");
const theme = document.querySelector("#loginTheme, #appTheme");
theme?.addEventListener("click", () => {
  const light = (login || document.body).classList.toggle("light");
  theme.setAttribute("aria-pressed", String(light));
  theme.querySelector("use").setAttribute("href", light ? "#i-moon" : "#i-sun");
  document.querySelector("#loginLogoImg, #brandFullLogo").src = light ? "/static/jb-auto-logo.svg" : "/static/jb-auto-logo-white.svg";
});
document.getElementById("sidebarToggle")?.addEventListener("click", event => {
  event.currentTarget.setAttribute("aria-pressed", String(document.body.classList.toggle("sidebar-mini")));
});
for (const link of document.querySelectorAll(".nav-item")) {
  if (link.href === location.href) link.classList.add("active");
}
document.addEventListener("click", event => {
  const button = event.target.closest("[data-goto]");
  if (button) location.assign("/?view="+encodeURIComponent(button.dataset.goto));
});