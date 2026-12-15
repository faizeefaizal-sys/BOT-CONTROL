// Alert that also works in the web app (iPhone home-screen version): React Native's Alert does nothing in a browser.
import { Alert as RNAlert, Platform } from 'react-native';

type Btn = { text?: string; onPress?: () => void; style?: 'default' | 'cancel' | 'destructive' };

export const Alert = {
  alert(title: string, message?: string, buttons?: Btn[]) {
    if (Platform.OS !== 'web') { RNAlert.alert(title, message, buttons as any); return; }
    const w = globalThis as any;
    const text = message ? `${title}\n\n${message}` : title;
    const list = buttons ?? [];
    const actions = list.filter((b) => b.style !== 'cancel');
    const cancel = list.find((b) => b.style === 'cancel');
    if (list.length <= 1) { w.alert(text); list[0]?.onPress?.(); return; }
    // two or more buttons: OK runs the first non-cancel action, Cancel runs the cancel button
    const label = actions[0]?.text ? `\n\nOK = ${actions[0].text}` : '';
    if (w.confirm(text + label)) actions[0]?.onPress?.(); else cancel?.onPress?.();
  },
};
