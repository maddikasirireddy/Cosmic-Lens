document.addEventListener("DOMContentLoaded", () => {
  // Replace this with a NEW key from https://api.nasa.gov/
  const API_KEY = "YOUR_NASA_API_KEY";

  const title = document.getElementById("title");
  const image = document.getElementById("img");
  const description = document.getElementById("desc");
  const datePicker = document.getElementById("datePicker");
  const hdToggle = document.getElementById("hdToggle");
  const fullBtn = document.getElementById("fullBtn");
  let currentAPOD = null;

  async function getAPOD(date = "") {
    title.textContent = "Loading...";
    description.textContent = "";
    image.style.display = "none";

    try {
      const datePart = date ? `&date=${encodeURIComponent(date)}` : "";
      const response = await fetch(
        `https://api.nasa.gov/planetary/apod?api_key=${API_KEY}${datePart}`
      );
      const data = await response.json();

      if (!response.ok || data.error) {
        throw new Error(data.error?.message || "Could not load NASA's picture.");
      }

      currentAPOD = data;
      title.textContent = data.title || "Astronomy Picture of the Day";
      description.textContent = data.explanation || "No description available.";

      if (data.media_type === "image") {
        image.src = hdToggle.checked && data.hdurl ? data.hdurl : data.url;
        image.alt = data.title || "NASA Astronomy Picture of the Day";
        image.style.display = "block";
      } else {
        image.removeAttribute("src");
        title.textContent += " (Video)";
        description.textContent += ` Video: ${data.url}`;
      }
    } catch (error) {
      title.textContent = "Unable to load today's space picture";
      description.textContent = `${error.message} Check your NASA API key and internet connection, then try again.`;
    }
  }

  datePicker.max = new Date().toISOString().split("T")[0];
  datePicker.addEventListener("change", () => getAPOD(datePicker.value));

  hdToggle.addEventListener("change", () => {
    if (currentAPOD?.media_type === "image") {
      image.src = hdToggle.checked && currentAPOD.hdurl
        ? currentAPOD.hdurl
        : currentAPOD.url;
    }
  });

  fullBtn.addEventListener("click", () => {
    if (!image.src || image.style.display === "none") return;
    if (image.requestFullscreen) image.requestFullscreen();
    else if (image.webkitRequestFullscreen) image.webkitRequestFullscreen();
  });

  const toggleBtn = document.getElementById("themeToggle");
  function setTheme(theme) {
    document.body.classList.toggle("light", theme === "light");
    toggleBtn.textContent = theme === "light" ? "🌙 Dark Mode" : "☀️ Light Mode";
    localStorage.setItem("theme", theme);
  }
  setTheme(localStorage.getItem("theme") || "dark");
  toggleBtn.addEventListener("click", () => {
    setTheme(document.body.classList.contains("light") ? "dark" : "light");
  });

  getAPOD();
});
