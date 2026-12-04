export interface PdfLine {
  text: string;
  page: number;
  /** PDF coordinate from the bottom-left of the page. */
  y: number;
  pageHeight: number;
  height: number;
}
