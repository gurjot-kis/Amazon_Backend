import { AppError } from "../../utils/AppError.js";

const TIMEZONE = "Asia/Kolkata";
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const FILTERS = new Set(["today", "week", "month", "custom"]);

const pad = (value) => String(value).padStart(2, "0");

export const formatDate = ({ year, month, day }) =>
  `${year}-${pad(month)}-${pad(day)}`;

const dateValue = ({ year, month, day }) => year * 10000 + month * 100 + day;

export const shiftDate = ({ year, month, day }, days) => {
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  };
};

export const startOfIstDay = (date) =>
  new Date(Date.UTC(date.year, date.month - 1, date.day) - IST_OFFSET_MS);

const todayInIndia = () => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(new Date());
  const get = (type) => parts.find((part) => part.type === type).value;
  const weekday = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }[
    get("weekday")
  ];

  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    weekday,
  };
};

const parseDate = (value, field) => {
  const match = DATE_RE.exec(String(value || "").trim());
  if (!match) throw new AppError(400, `${field} must be YYYY-MM-DD`);

  const date = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
  const probe = new Date(Date.UTC(date.year, date.month - 1, date.day));
  if (
    probe.getUTCFullYear() !== date.year ||
    probe.getUTCMonth() !== date.month - 1 ||
    probe.getUTCDate() !== date.day
  ) {
    throw new AppError(400, `${field} must be YYYY-MM-DD`);
  }
  return date;
};

export const resolveDateRange = ({ filter, start_date, end_date }) => {
  const rawFilter = String(filter || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
  const normalized = rawFilter === "custom_date" ? "custom" : rawFilter;

  if (!normalized || normalized === "all") {
    return { filter: "all", start: null, end: null };
  }
  if (!FILTERS.has(normalized)) {
    throw new AppError(400, "filter must be today, week, month, or custom");
  }

  const today = todayInIndia();

  if (normalized === "today") {
    return { filter: "today", start: today, end: today };
  }

  if (normalized === "week") {
    const daysFromMonday = today.weekday === 0 ? 6 : today.weekday - 1;
    return {
      filter: "week",
      start: shiftDate(today, -daysFromMonday),
      end: shiftDate(today, 6 - daysFromMonday),
    };
  }

  if (normalized === "month") {
    const lastDay = new Date(Date.UTC(today.year, today.month, 0)).getUTCDate();
    return {
      filter: "month",
      start: { year: today.year, month: today.month, day: 1 },
      end: { year: today.year, month: today.month, day: lastDay },
    };
  }

  if (!start_date || !end_date) {
    throw new AppError(400, "start_date and end_date are required for custom");
  }

  const start = parseDate(start_date, "start_date");
  const end = parseDate(end_date, "end_date");
  if (dateValue(start) > dateValue(end)) {
    throw new AppError(400, "start_date cannot be after end_date");
  }

  return { filter: "custom", start, end };
};
