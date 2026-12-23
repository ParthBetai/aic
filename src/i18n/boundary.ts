/** The error screen runs in the browser. This keeps both full language files out of its download. */
export const boundaryText = {
  en: {
    title: "This page did not load",
    body: "Nothing you saved is lost. Check your connection and try again.",
    retry: "Try again",
  },
  hi: {
    title: "यह पृष्ठ नहीं खुला",
    body: "आपका सहेजा हुआ सुरक्षित है। कनेक्शन जाँचें और फिर कोशिश करें।",
    retry: "फिर कोशिश करें",
  },
} as const;
