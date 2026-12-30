import { useEffect, useRef } from 'react';

/** La miniatura de un archivo recién elegido, antes de subirlo. Su nombre va al lado. */
export function LocalImage({ file }: { file: File }) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url = URL.createObjectURL(file);
    if (image.current) image.current.src = url;
    // Al cambiar de archivo o cerrar, no se queda ocupando memoria
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return <img ref={image} alt="" className="bg-soft h-20 max-w-full rounded-lg object-contain" />;
}
