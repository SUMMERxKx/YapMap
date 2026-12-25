import Constants, { ExecutionEnvironment } from 'expo-constants';

/**
 * True inside the Expo Go app, which can't run anything in the background, show a Live Activity
 * or load expo-widgets. A development, preview or store build returns false.
 */
export const inExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
