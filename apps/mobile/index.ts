import { registerRootComponent } from 'expo';
import { registerWidgetTaskHandler } from 'react-native-android-widget';
import './src/background/backgroundAlerts';
import App from './src/App';
import { widgetTaskHandler } from './src/widget/widgetTaskHandler';

registerRootComponent(App);
registerWidgetTaskHandler(widgetTaskHandler);
