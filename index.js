// index.js
import './polyfill'
import 'expo-router/entry'
import { registerWidgetTaskHandler } from 'react-native-android-widget'

import { widgetTaskHandler } from './src/features/gap/widget/widget-data'

registerWidgetTaskHandler(widgetTaskHandler)
