#include <Arduino.h>

#include "Drawer.h"
#include "config.h"

void setup() {
  Serial.begin(9600);
  configureServos();
  initializeDrawer();
}

void loop() {
  processDrawerSerial();
}
