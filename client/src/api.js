const base =
  (import.meta.env.VITE_API_URL || "http://localhost:3000").replace(/\/$/, "") +
  "/api";

// The staff code lives in sessionStorage, so it is forgotten when the browser tab closes.
const KEY = "washtrack_staff_code";
export const getStaffCode = () => {
  try {
    return sessionStorage.getItem(KEY) || "";
  } catch {
    return "";
  }
};
export const setStaffCode = (code) => {
  try {
    sessionStorage.setItem(KEY, code);
  } catch {
    /* storage unavailable */
  }
};
export const clearStaffCode = () => {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* storage unavailable */
  }
  window.dispatchEvent(new Event("staff-locked"));
};

export async function api(path, options = {}) {
  const code = getStaffCode();
  const response = await fetch(`${base}${path}`, {
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(code ? { "x-staff-code": code } : {}),
      ...options.headers,
    },
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  // A saved code that stopped working (for example, the code was changed): lock the staff pages again.
  if (response.status === 401 && code && path !== "/staff/verify")
    clearStaffCode();
  if (!response.ok)
    throw new Error(data.error || "The request could not be completed.");
  return data;
}
