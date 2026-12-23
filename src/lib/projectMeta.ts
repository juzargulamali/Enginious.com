/** The place and year line of a project card. The year is left out when the title already carries it, so it is never printed twice. Stored titles are not changed. */
export function placeYear(p: { title: string; location?: string; year?: number }): string {
  const showYear = !!p.year && p.year > 0 && !p.title.includes(String(p.year));
  return [p.location, showYear ? p.year : ""].filter(Boolean).join(" · ");
}
