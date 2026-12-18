import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Stress Lab | MiniProyecto SO',
  description: 'Panel de control de estrés para el mini-proyecto de Sistemas Operativos',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
