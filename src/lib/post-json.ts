export interface ApiAnswer {
  error?: string;
  field?: string;
  warnings?: string[];
  next?: string;
  message?: string;
  notice?: string;
}

/** Never throws: with no answer, or a refusal without a reason, the person gets failedText. */
export async function postJson<T extends object = ApiAnswer>(
  url: string,
  body: object,
  failedText: string
): Promise<T & ApiAnswer> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const answer = (await response.json()) as T & ApiAnswer;
    return response.ok || answer.warnings ? answer : { ...answer, error: answer.error ?? failedText };
  } catch {
    return { error: failedText } as T & ApiAnswer;
  }
}
