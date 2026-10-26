import { ConfirmDialog } from '@/components/ConfirmDialog';
import { StatusBar } from '@/components/StatusBar';
import { TabBar } from '@/components/TabBar';
import { TabPanel } from '@/features/tabs/TabPanel';
import { useShortcuts } from '@/features/tabs/useShortcuts';
import { useTabIds } from '@/stores/tabs';
import styles from './App.module.css';

export default function App() {
    useShortcuts();
    const ids = useTabIds();

    return (
        <div className={styles.window}>
            <TabBar />
            <main className={styles.panels}>
                {ids.map(id => (
                    <TabPanel key={id} id={id} />
                ))}
            </main>
            <StatusBar />
            <ConfirmDialog />
        </div>
    );
}
