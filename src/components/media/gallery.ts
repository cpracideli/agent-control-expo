// Imagens da conversa, para o visualizador navegar entre elas. É um getter estável: não re-renderiza as mensagens.
import { createContext, useContext } from 'react';
import type { MediaItem } from '@/lib/media/kinds';

export const GalleryContext = createContext<() => MediaItem[]>(() => []);
export const useGallery = () => useContext(GalleryContext);
