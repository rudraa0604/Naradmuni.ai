import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  const now = new Date();
  return [
    { url: `${baseUrl}/`, lastModified: now, changeFrequency: "weekly", priority: 1.0 },
    { url: `${baseUrl}/search`, lastModified: now, changeFrequency: "daily", priority: 0.9 },
    { url: `${baseUrl}/charts`, lastModified: now, changeFrequency: "hourly", priority: 0.9 },
    { url: `${baseUrl}/options`, lastModified: now, changeFrequency: "hourly", priority: 0.9 },
    { url: `${baseUrl}/live`, lastModified: now, changeFrequency: "hourly", priority: 0.9 },
    { url: `${baseUrl}/compare`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${baseUrl}/privacy`, lastModified: now, changeFrequency: "monthly", priority: 0.3 },
    { url: `${baseUrl}/terms`, lastModified: now, changeFrequency: "monthly", priority: 0.3 },
  ];
}
