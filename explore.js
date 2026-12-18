
document.addEventListener("DOMContentLoaded", () => {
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
      const response = await fetch("/api/apod?count=10");

      const data = await response.json();

      if (!response.ok || data.error || !Array.isArray(data)) {
        throw new Error(
          data.error?.message ||
            (typeof data.error === "string" ? data.error : "") ||
            data.msg ||
            "NASA returned an unexpected response."
        );
      }

      apodData = data;
      updateDisplay();

    } catch (error) {
      container.textContent =
        error.message + " Please try again.";
    } finally {
      randomBtn.disabled = false;
    }
  }

  function render(items) {
    container.innerHTML = "";

    if (items.length === 0) {
      container.textContent =
        "No results found. Try another search or filter.";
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
      explanation.textContent = item.explanation || "No description available.";

      card.appendChild(explanation);

      if (item.media_type === "image") {
        const image = document.createElement("img");
        image.src = item.url || item.hdurl || "";
        image.alt = item.alt || item.title || "NASA space image";
        image.loading = "lazy";
        image.className = "space-img";
        card.appendChild(image);

      } else {
        const articleUrl = item.permalink || item.url;
        if (articleUrl) {
          const link = document.createElement("a");
          link.href = articleUrl;
          link.textContent = "View on NASA";
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          card.appendChild(link);
        }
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
