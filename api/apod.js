export default async function handler(req, res) {
  try {
    const { date } = req.query;

    const params = new URLSearchParams();

    if (date) {
      params.append("date", date);
    }

    params.append("api_key", process.env.NASA_API_KEY);

    const response = await fetch(
      `https://api.nasa.gov/planetary/apod?${params.toString()}`
    );

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json(data);
    }

    return res.status(200).json(data);
  } catch (error) {
    return res.status(500).json({ error: "Unable to fetch NASA data" });
  }
}
