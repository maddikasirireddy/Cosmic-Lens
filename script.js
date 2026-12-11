document.addEventListener("DOMContentLoaded", () => {
  const title = document.getElementById("title");
  const image = document.getElementById("img");
  const description = document.getElementById("desc");
  const datePicker = document.getElementById("datePicker");
  const hdToggle = document.getElementById("hdToggle");
  const fullBtn = document.getElementById("fullBtn");
  const toggleBtn = document.getElementById("themeToggle");

  let currentAPOD = null;

  async function getAPOD(date = "") {
    title.textContent = "Loading...";
    description.textContent = "";
    image.style.display = "none";

    try {
      let url = "https://science.nasa.gov/wp-json/wp/v2/apod-basic";

      if (date) {
        const nasaDate = date.replaceAll("-", "").slice(2);
        url += `/${nasaDate}`;
      }

      const response = await fetch(url);

      if (!response.ok) {
        throw new Error("Could not load NASA's picture.");
      }

      const data = await response.json();

      currentAPOD = data;

      title.textContent = data.title || "Astronomy Picture of the Day";

      // Display NASA's formatted HTML description
      const content = document.createElement("div");

      content.innerHTML = data.basic_html || data.explanation || "No description available.";

      content.querySelectorAll("img, picture, figure").forEach((element) => {
        element.remove();
      });

      description.innerHTML = content.innerHTML;

      if (data.media_type === "image") {
        image.src = data.hdurl || "";
        image.alt = data.alt || data.title || "NASA space image";
        image.style.display = "block";
      } else {
        image.removeAttribute("src");
        title.textContent += " (Video)";
        description.textContent +=
          "\n\nThis entry contains video or other media. Visit NASA's page: " +
          data.permalink;
      }
    } catch (error) {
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
    if (currentAPOD?.media_type === "image") {
      image.src = currentAPOD.hdurl || "";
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
