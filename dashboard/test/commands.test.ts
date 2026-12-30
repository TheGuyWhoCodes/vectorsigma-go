import { expect, test } from 'vitest'
import { parseCommand, plain, seconds, type Command } from '../src/main/commands'

const all = (cases: Record<string, Command | null>) => {
  for (const [said, meant] of Object.entries(cases)) expect(parseCommand(said), said).toEqual(meant)
}

test('hears numbers however they are written', () => {
  expect(plain('Set a timer for Twenty-Five minutes, please.')).toBe('set a timer for 25 minutes')
  expect(plain('Volume to 40%')).toBe('volume to 40 percent')
  const lengths: Record<string, number | null> = {
    '10 minutes': 600, 'an hour and a half': 5400, '1 hour and 30 minutes': 5400, '2 and a half minutes': 150, 'half an hour': 1800,
    'a quarter of an hour': 900, '90 seconds': 90, '1 hour 5 minutes 10 seconds': 3910, 'a couple of minutes': 120, '1.5 hours': 5400,
    'a minute': 60, '3 quarters of an hour': 2700, 'half a minute': 30, '10': null, 'pasta': null, '10 minutes of peace': null, '0 minutes': null
  }
  for (const [said, meant] of Object.entries(lengths)) expect(seconds(said), said).toBe(meant)
})

test('starts timers', () => {
  const t = (s: number, label: string | null = null): Command => ({ do: 'timer', seconds: s, label })
  all({
    'Set a timer for ten minutes.': t(600),
    'Set a 10-minute timer': t(600),
    'set a ten minute timer please': t(600),
    'Start a timer for 1 hour and 15 minutes': t(4500),
    'Timer 5 minutes': t(300),
    '5 minute timer': t(300),
    'Can you set a timer for 90 seconds?': t(90),
    'Set another timer for half an hour': t(1800),
    'Set an hour and a half timer': t(5400),
    'Set a timer for 5:30': t(330),
    'Set a pasta timer for 9 minutes': t(540, 'pasta'),
    'Set a 9 minute pasta timer': t(540, 'pasta'),
    'Set a timer for 9 minutes for the pasta': t(540, 'pasta'),
    'Set a timer for 9 minutes called garlic bread': t(540, 'garlic bread'),
    'Set a timer for the eggs for seven minutes': t(420, 'eggs'),
    'Add another 5 minute timer': t(300),
    'Set a timer': { do: 'timer-needs-length' }
  })
})

test('changes timers', () => {
  all({
    'Cancel the timer': { do: 'timer-cancel', which: {} },
    'Stop the pasta timer': { do: 'timer-cancel', which: { label: 'pasta' } },
    'Cancel my 10 minute timer': { do: 'timer-cancel', which: { seconds: 600 } },
    'Cancel all timers': { do: 'timer-cancel', which: { all: true } },
    'Cancel all of my timers': { do: 'timer-cancel', which: { all: true } },
    'Pause the timer': { do: 'timer-pause', which: {} },
    'Resume the egg timer': { do: 'timer-resume', which: { label: 'egg' } },
    'Add five minutes to the timer': { do: 'timer-add', seconds: 300, which: {} },
    'Add 2 minutes to the pasta timer': { do: 'timer-add', seconds: 120, which: { label: 'pasta' } },
    'Give me another minute': { do: 'timer-add', seconds: 60, which: {} },
    'Give me 5 more minutes': { do: 'timer-add', seconds: 300, which: {} },
    'How much time is left?': { do: 'timer-left', which: {} },
    'How much time is left on the timer?': { do: 'timer-left', which: {} },
    'How long is left on the pasta timer?': { do: 'timer-left', which: { label: 'pasta' } },
    'Check the timer': { do: 'timer-left', which: {} }
  })
})

test('changes the volume and the screen', () => {
  all({
    'Turn it down': { do: 'volume', by: -10 },
    'Turn down the volume.': { do: 'volume', by: -10 },
    'Turn the volume up a little': { do: 'volume', by: 5 },
    'Turn it up a lot': { do: 'volume', by: 25 },
    'Turn the volume down by 20%': { do: 'volume', by: -20 },
    'Louder': { do: 'volume', by: 10 },
    'Set the volume to 40 percent': { do: 'volume', to: 40 },
    'Volume 6': { do: 'volume', to: 60 },
    'Set volume to 5%': { do: 'volume', to: 5 },
    'Volume to max': { do: 'volume', to: 100 },
    'Mute': { do: 'volume', to: 0 },
    'Mute the microphone': { do: 'mic-off' },
    'Unmute': { do: 'unmute' },
    'Dim the screen': { do: 'brightness', by: -10 },
    'Make the screen brighter': { do: 'brightness', by: 10 },
    'Make the display a little darker': { do: 'brightness', by: -5 },
    'Turn down the brightness': { do: 'brightness', by: -10 },
    'Set screen brightness to thirty percent': { do: 'brightness', to: 30 },
    'Turn off the screen': { do: 'screen', on: false },
    'Go to sleep': { do: 'screen', on: false },
    'Wake up': { do: 'screen', on: true },
    'Go home': { do: 'show', view: 'home' },
    'Show me the weather': { do: 'show', view: 'weather' },
    'Open the lights': { do: 'show', view: 'lights' },
    'Show my timers': { do: 'show', view: 'timers' },
    'Stop': { do: 'stop' },
    'Never mind': { do: 'stop' }
  })
})

test('leaves everything else to the house and the assistant', () => {
  for (const said of [
    'Turn down the TV', 'Turn down the volume on the TV', 'Turn down the volume in the living room', 'Set the kitchen brightness to 50',
    'Turn off the kitchen lights', 'Turn off the lights', 'Dim the lights', 'Turn on the kitchen light for ten minutes', 'Turn it off', 'Turn up the heat',
    'Set the thermostat to 70', "What's the weather?", "What's the weather like tomorrow?", 'How long do I boil an egg?', 'How long is the flight to Denver?',
    'Remind me in ten minutes to call mom', 'Set an alarm for 7 am', 'Stop the music', 'Stop the robot vacuum', 'Cancel my subscription', 'Cancel my meeting at 3',
    'Add milk to the shopping list', 'Add 5 eggs to the list', 'How much is left on my mortgage?', 'What is a kitchen timer?', 'Who invented the timer?', 'Tell me about home',
    'Show me recipes for soup', 'Show me the weather in Paris', 'Play something louder than this', 'Is the volume up?', 'Good night', 'Set the mood', 'Home Assistant', 'Pause the music',
    'Turn off the timer light in the bathroom', 'Mute the TV', '', '...', 'a '.repeat(200)
  ]) expect(parseCommand(said), said).toBeNull()
})
