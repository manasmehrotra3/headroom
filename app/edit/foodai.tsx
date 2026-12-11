import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Linking } from 'react-native';

import { TUNABLES } from '@/config/tunables';
import { deleteFoodAiKey, FoodAiError, hasFoodAiKey, saveFoodAiKey, testFoodAiKey } from '@/services/foodPhotoAi';
import { Body, Button, Card, Field, Screen, SectionLabel } from '@/ui/components';

const CONSOLE_KEYS_URL = 'https://platform.claude.com/settings/keys';

/** The Anthropic API key for meal-photo estimates. Kept in secure storage on this phone only. */
export default function FoodAiSettings() {
  const [keySaved, setKeySaved] = useState<boolean | null>(null);
  const [keyText, setKeyText] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void hasFoodAiKey().then(setKeySaved);
  }, []);

  /** Saves the key and checks it. A newly pasted key that Anthropic rejects is deleted again. */
  const save = async () => {
    const key = keyText.trim();
    if (!key) return setStatus('Paste your API key first.');
    setBusy(true);
    setStatus('Saved. Checking with Anthropic…');
    try {
      await saveFoodAiKey(key);
      setKeySaved(true);
      setKeyText('');
      setStatus(await testFoodAiKey());
    } catch (error) {
      if (error instanceof FoodAiError && error.kind === 'bad_key') {
        await deleteFoodAiKey();
        setKeySaved(false);
        setStatus('Anthropic did not accept that key, so it was not saved. Check you copied all of it.');
      } else {
        setStatus(error instanceof Error ? error.message : String(error));
      }
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    setBusy(true);
    setStatus('Checking with Anthropic…');
    try {
      setStatus(await testFoodAiKey());
    } catch (error) {
      setStatus(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const remove = () =>
    Alert.alert('Remove the API key?', 'The key is deleted from this phone. To stop it working anywhere, also delete it in the Claude Console.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          await deleteFoodAiKey();
          setKeySaved(false);
          setStatus('Key removed.');
        },
      },
    ]);

  return (
    <>
      <Stack.Screen options={{ title: 'Food photo AI' }} />
      <Screen edges={['bottom']}>
        <SectionLabel>Anthropic API key</SectionLabel>
        <Card>
          <Body>{keySaved === null ? 'Checking…' : keySaved ? 'Key saved' : 'No key saved'}</Body>
          <Body dim>
            Meal photos are read by Claude ({TUNABLES.foodAi.model}). Create an API key in the Claude Console, copy it, and paste it here. It is kept in this phone&apos;s secure storage
            and nowhere else: not in the app&apos;s code, not in backups, and it is only ever sent to Anthropic. This is billed per photo to your Console account, separately from any
            Claude subscription.
          </Body>
          <Field label={keySaved ? 'Replace the key' : 'Key'} value={keyText} onChangeText={setKeyText} placeholder="sk-ant-…" secret />
          <Button label={busy ? 'Working…' : 'Save key'} onPress={save} disabled={busy} />
          {keySaved ? <Button variant="secondary" label="Test the key" onPress={test} disabled={busy} /> : null}
          {keySaved ? <Button variant="danger" label="Remove the key" onPress={remove} disabled={busy} /> : null}
          {status ? <Body>{status}</Body> : null}
        </Card>

        <SectionLabel>Keep it safe</SectionLabel>
        <Card tone="low">
          <Body dim>
            Set a monthly spend limit for the key&apos;s workspace in the Console, so a lost phone can never run up a large bill. Only the photo, your note and the names of foods in
            your list are sent; no health data leaves the phone.
          </Body>
          <Button variant="secondary" label="Open the Claude Console" onPress={() => void Linking.openURL(CONSOLE_KEYS_URL)} />
        </Card>
      </Screen>
    </>
  );
}
