import { Stack } from 'expo-router';
import type { ReactNode } from 'react';

import { Button, ErrorList, Screen } from '@/ui/components';
import { M3Enter } from '@/ui/motion';

/** Frame for a Settings edit screen: header title, animated form content, and a Save button in thumb reach. */
export function EditScreen({
  title,
  errors = [],
  onSave,
  children,
}: {
  title: string;
  errors?: string[];
  onSave: () => void;
  children: ReactNode;
}) {
  return (
    <>
      <Stack.Screen options={{ title }} />
      <Screen
        edges={['bottom']}
        footer={
          <>
            <ErrorList errors={errors} />
            <Button label="Save" onPress={onSave} />
          </>
        }
      >
        <M3Enter index={0}>{children}</M3Enter>
      </Screen>
    </>
  );
}
