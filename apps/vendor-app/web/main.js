import { AppRegistry } from 'react-native'
import App from '../App'

// A phone never scrolls the screen sideways to reach a field that is still sliding in.
const focus = HTMLElement.prototype.focus
HTMLElement.prototype.focus = function (options) {
  focus.call(this, { ...options, preventScroll: true })
}

AppRegistry.registerComponent('Infinity', () => App)
AppRegistry.runApplication('Infinity', { rootTag: document.getElementById('root') })
