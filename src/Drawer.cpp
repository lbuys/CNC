#include "Drawer.h"

#include <stdlib.h>
#include <string.h>

#include "config.h"

namespace {
constexpr size_t SERIAL_BUFFER_SIZE = 64;
char serialBuffer[SERIAL_BUFFER_SIZE];
size_t serialLength = 0;

void sendStatus(const char* message) {
  Serial.println(message);
}

void handleCommand(char* command) {
  if (strcmp(command, "PING") == 0) {
    sendStatus("READY");
    return;
  }

  if (strcmp(command, "BEGIN") == 0) {
    sendStatus("BEGIN_OK");
    return;
  }

  if (strcmp(command, "END") == 0) {
    penUp();
    sendStatus("END_OK");
    return;
  }

  if (strcmp(command, "HOMEZERO") == 0) {
    setHomeToCurrentPosition();
    sendStatus("HOME_ZERO_OK");
    return;
  }

  if (strncmp(command, "SETPOS ", 7) == 0) {
    char* xToken = strtok(command + 7, " ");
    char* yToken = strtok(nullptr, " ");

    if (xToken == nullptr || yToken == nullptr) {
      sendStatus("ERR BAD_SETPOS");
      return;
    }

    setCurrentPosition(static_cast<float>(atof(xToken)),
                       static_cast<float>(atof(yToken)));
    sendStatus("SET_POS_OK");
    return;
  }

  if (strcmp(command, "PENUP") == 0) {
    penUp();
    sendStatus("PEN_UP_OK");
    return;
  }

  if (strcmp(command, "PENDOWN") == 0) {
    penDown();
    sendStatus("PEN_DOWN_OK");
    return;
  }

  if (strncmp(command, "MOVE ", 5) == 0) {
    char* xToken = strtok(command + 5, " ");
    char* yToken = strtok(nullptr, " ");

    if (xToken == nullptr || yToken == nullptr) {
      sendStatus("ERR BAD_MOVE");
      return;
    }

    const float x = static_cast<float>(atof(xToken));
    const float y = static_cast<float>(atof(yToken));

    if (moveToXY(x, y)) {
      Serial.print("OK ");
      Serial.print(x, 2);
      Serial.print(" ");
      Serial.println(y, 2);
    } else {
      sendStatus("ERR OUT_OF_RANGE");
    }

    return;
  }

  sendStatus("ERR UNKNOWN");
}
}

void initializeDrawer() {
  serialLength = 0;
  penUp();
  disableMotors();
  sendStatus("DRAWER_READY");
}

void processDrawerSerial() {
  while (Serial.available() > 0) {
    const char incoming = static_cast<char>(Serial.read());

    if (incoming == '\r') {
      continue;
    }

    if (incoming == '\n') {
      serialBuffer[serialLength] = '\0';
      if (serialLength > 0) {
        handleCommand(serialBuffer);
      }
      serialLength = 0;
      continue;
    }

    if (serialLength < SERIAL_BUFFER_SIZE - 1) {
      serialBuffer[serialLength++] = incoming;
    } else {
      serialLength = 0;
      sendStatus("ERR LINE_TOO_LONG");
    }
  }
}
