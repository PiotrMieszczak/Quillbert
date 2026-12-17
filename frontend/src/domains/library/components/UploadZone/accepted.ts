// By extension: browsers report MIME types for .md and .docx inconsistently, often as "".
export const ACCEPTED = [".pdf", ".md", ".txt", ".docx"];

export const isAccepted = (file: File) =>
  ACCEPTED.some((extension) => file.name.toLowerCase().endsWith(extension));
