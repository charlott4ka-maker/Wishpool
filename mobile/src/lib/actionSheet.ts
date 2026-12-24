// A short list of actions: the iOS action sheet, the Material 3 bottom sheet on
// Android (components/ActionSheetM3, hosted by the root layout), an alert
// anywhere else.
import { ActionSheetIOS, Alert, Platform } from "react-native";

import { actionSheetReady, openActionSheet } from "../components/ActionSheetM3";

export function actionSheet(title: string, cancel: string, actions: [string, () => void][], destructive?: number, message?: string) {
  const options = [...actions.map((a) => a[0]), cancel];
  if (Platform.OS === "ios") {
    ActionSheetIOS.showActionSheetWithOptions(
      { title, message, options, destructiveButtonIndex: destructive, cancelButtonIndex: actions.length, userInterfaceStyle: "dark" },
      (i) => i < actions.length && actions[i][1](),
    );
  } else if (actionSheetReady()) {
    openActionSheet({ title, cancel, actions, destructive, message });
  } else {
    Alert.alert(title, "", [...actions.map(([text, onPress]) => ({ text, onPress })), { text: cancel, style: "cancel" as const }]);
  }
}
