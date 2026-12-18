(function () {
  var root = document.documentElement;
  var saved = "dark";
  try { saved = localStorage.getItem("theme") || "dark"; } catch (e) { /* storage unavailable */ }
  root.setAttribute("data-theme", saved === "light" ? "light" : "dark");
  document.getElementById("theme").addEventListener("click", function () {
    var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    root.setAttribute("data-theme", next);
    try { localStorage.setItem("theme", next); } catch (e) { /* storage unavailable */ }
  });
})();
