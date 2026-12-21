export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status; // 0 means that the server was not reached
  }
}

// Every API call goes through here so errors look the same everywhere.
export async function api(path, { method = 'GET', body, token } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Can't reach the server. Check your connection and try again.", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(data?.error ?? `Something went wrong (${res.status})`, res.status);
  return data;
}
