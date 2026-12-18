import { Toaster } from 'sonner';
import { isLight, useSettings } from '../lib/settings';
export function Toasts() {
  const { language } = useSettings();
  return (
    <Toaster
      position={language === 'ar' ? 'bottom-right' : 'bottom-left'}
      theme={isLight() ? 'light' : 'dark'}
      richColors
      closeButton
    />
  );
}
