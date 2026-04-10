document.addEventListener("DOMContentLoaded", () => {
  const API_KEY = "YOUR_NASA_API_KEY";
  let apodData = [];

  const container = document.getElementById("container");
  const searchInput = document.getElementById("search");
  const filterSelect = document.getElementById("filter");
  const randomBtn = document.getElementById("randomBtn");
  const toggleBtn = document.getElementById("themeToggle");

  async function getRandomAPOD() {
    container.textContent = "Loading space pictures...";
    randomBtn.disabled = true;

    try {
      const response = await fetch(
        `https://api.nasa.gov/planetary/apod?api_key=${API_KEY}&count=10`
      );
      const data = await response.json();

      if (!response.ok || data.error || !Array.isArray(data)) {
        throw new Error(
          data.error?.message || "NASA returned an unexpected response."
        );
      }

      apodData = data;
      updateDisplay();
    } catch (error) {
      container.textContent =
        `${error.message} Check your NASA API key and internet connection, then try again.`;
    } finally {
      randomBtn.disabled = false;
    }
  }

  function render(items) {
    container.innerHTML = "";

    if (items.length === 0) {
      container.textContent = "No results found. Try another search or filter.";
      return;
    }

    items.forEach((item) => {
      const card = document.createElement("div");
      card.className = "apod-card";

      const heading = document.createElement("h3");
      heading.textContent = item.title || "Untitled";
      card.appendChild(heading);

      const date = document.createElement("p");
      date.textContent = item.date || "";
      card.appendChild(date);

      const explanation = document.createElement("p");
      const text = item.explanation || "No description available.";
      explanation.textContent =
        text.length > 150 ? `${text.slice(0, 150)}...` : text;
      card.appendChild(explanation);

      if (item.media_type === "image") {
        const image = document.createElement("img");
        image.src = item.hdurl || item.url;
        image.alt = item.title || "NASA astronomy picture";
        image.loading = "lazy";
        image.className = "space-img";
        card.appendChild(image);
      } else if (item.media_type === "video") {
        const link = document.createElement("a");
        link.href = item.url;
        link.textContent = "Watch NASA video";
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        card.appendChild(link);
      }

      container.appendChild(card);
    });
  }

  function updateDisplay() {
    const searchValue = searchInput.value.trim().toLowerCase();
    const filterValue = filterSelect.value;

    const filtered = apodData.filter((item) => {
      const text =
        `${item.title || ""} ${item.explanation || ""}`.toLowerCase();

      const matchesSearch = text.includes(searchValue);
      const matchesType =
        filterValue === "all" || item.media_type === filterValue;

      return matchesSearch && matchesType;
    });

    render(filtered);
  }

  randomBtn.addEventListener("click", getRandomAPOD);
  searchInput.addEventListener("input", updateDisplay);
  filterSelect.addEventListener("change", updateDisplay);

  function setTheme(theme) {
    document.body.classList.toggle("light", theme === "light");
    toggleBtn.textContent =
      theme === "light" ? "🌙 Dark Mode" : "☀️ Light Mode";
    localStorage.setItem("theme", theme);
  }

  setTheme(localStorage.getItem("theme") || "dark");

  toggleBtn.addEventListener("click", () => {
    setTheme(
      document.body.classList.contains("light") ? "dark" : "light"
    );
  });

  getRandomAPOD();
});
