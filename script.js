
document.addEventListener("DOMContentLoaded", () => {
  const title = document.getElementById("title");
  const image = document.getElementById("img");
  image.insertAdjacentElement("afterend", title);
  const description = document.getElementById("desc");
  const datePicker = document.getElementById("datePicker");
  const hdToggle = document.getElementById("hdToggle");
  const fullBtn = document.getElementById("fullBtn");
  const toggleBtn = document.getElementById("themeToggle");

  let currentAPOD = null;

  function hasMultipleResolutions(apod) {
    return Boolean(
      apod?.media_type === "image" &&
        apod.hdurl &&
        apod.url &&
        apod.hdurl !== apod.url
    );
  }

  async function getAPOD(date = "") {
    title.textContent = "Loading...";
    description.textContent = "";
    image.style.display = "none";

    try {
      let url = "/api/apod";

      if (date) {
        url += `?date=${encodeURIComponent(date)}`;
      }

      const response = await fetch(url);
      const data = await response.json();

      if (!response.ok || data.error) {
        throw new Error(
          data.error?.message ||
            (typeof data.error === "string" ? data.error : "") ||
            data.msg ||
            "Could not load NASA's picture."
        );
      }

      currentAPOD = data;

      title.textContent = data.title || "Astronomy Picture of the Day";

      // Display only the explanation, not the entire NASA page
      description.textContent =
        data.explanation || "No description available.";

      if (data.media_type === "image") {
        const stdUrl = data.url || data.hdurl || "";
        const canSwitchHd = hasMultipleResolutions(data);
        hdToggle.disabled = !canSwitchHd;
        image.src = canSwitchHd && hdToggle.checked ? data.hdurl : stdUrl;
        image.alt = data.alt || data.title || "NASA space image";
        image.style.display = "block";
      } else {
        hdToggle.disabled = true;
        image.removeAttribute("src");

        title.textContent += " (Video)";

        const message = document.createElement("p");
        message.textContent =
          "This entry contains video or other media. ";

        const articleUrl = data.permalink || data.url;
        if (articleUrl) {
          const link = document.createElement("a");
          link.href = articleUrl;
          link.textContent = "View on NASA";
          link.target = "_blank";
          link.rel = "noopener noreferrer";

          message.appendChild(link);
        }
        description.appendChild(message);
      }

    } catch (error) {
      hdToggle.disabled = true;
      title.textContent = "Unable to load today's space picture";
      description.textContent =
        error.message + " Check your internet connection and try again.";
    }
  }

  // Date picker
  datePicker.max = new Date().toISOString().split("T")[0];

  datePicker.addEventListener("change", () => {
    getAPOD(datePicker.value);
  });

  // HD toggle
  hdToggle.addEventListener("change", () => {
    if (hasMultipleResolutions(currentAPOD)) {
      image.src = hdToggle.checked
        ? currentAPOD.hdurl
        : currentAPOD.url || currentAPOD.hdurl || "";
    }
  });

  // Fullscreen
  fullBtn.addEventListener("click", () => {
    if (!image.src || image.style.display === "none") return;

    if (image.requestFullscreen) {
      image.requestFullscreen();
    } else if (image.webkitRequestFullscreen) {
      image.webkitRequestFullscreen();
    }
  });

  // Theme
  function setTheme(theme) {
    document.body.classList.toggle("light", theme === "light");

    toggleBtn.textContent =
      theme === "light" ? "🌙 Dark Mode" : "☀️ Light Mode";

    localStorage.setItem("theme", theme);
  }

  setTheme(localStorage.getItem("theme") || "dark");

  toggleBtn.addEventListener("click", () => {
    const newTheme = document.body.classList.contains("light")
      ? "dark"
      : "light";

    setTheme(newTheme);
  });

  // Load today's picture
  getAPOD();
});
