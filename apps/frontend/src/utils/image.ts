// Reduz a foto no aparelho antes de enviar: a câmera do celular gera arquivos
// de vários MB, e pro avatar bastam 512 px no lado maior. Sai JPEG.
const MAX_SIDE = 512;
const JPEG_QUALITY = 0.85;

export async function resizeImageToJpeg(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const blob = await new Promise<Blob | null>(resolve =>
    canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
  );
  if (!blob) throw new Error("Não foi possível processar a imagem");
  return new File([blob], "foto.jpg", { type: "image/jpeg" });
}
