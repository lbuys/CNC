#include "Drawer.h"

#include <stdlib.h>
#include <string.h>
#include <ctype.h>
#include "config.h"

namespace {
constexpr size_t SERIAL_BUFFER_SIZE = 96;
char serialBuffer[SERIAL_BUFFER_SIZE];
size_t serialLength = 0;
bool absoluteMode = true;
int motionMode = -1;
float feedRate = 300.0f;
float unitScale = 25.4f;

void reply(const char* text) { Serial.println(text); }

void replyPosition(bool acknowledge) {
  const Point2D xy = getEstimatedXY();
  if (acknowledge) Serial.print("ok ");
  Serial.print("X:"); Serial.print(xy.x, 2);
  Serial.print(" Y:"); Serial.print(xy.y, 2);
  Serial.print(" Z:"); Serial.println(getEstimatedZ(), 2);
}

void replyTuning(bool acknowledge) {
  if (acknowledge) Serial.print("ok ");
  Serial.print("TUNE X="); Serial.print(getAxisStepsPerMm('X') * 25.4f, 2);
  Serial.print(" Y="); Serial.print(getAxisStepsPerMm('Y') * 25.4f, 2);
  Serial.print(" Z="); Serial.println(getAxisStepsPerMm('Z') * 25.4f, 2);
}

bool numberAfter(const char* line, char letter, float& value) {
  for (const char* p = line; *p; ++p) {
    if (toupper(static_cast<unsigned char>(*p)) == letter) {
      const char* number = p + 1;
      while (*number == ' ' || *number == '\t') ++number;
      if (!(isdigit(static_cast<unsigned char>(*number)) || *number == '-' || *number == '+' || *number == '.')) return false;
      value = static_cast<float>(atof(number));
      return true;
    }
  }
  return false;
}

void handleGcode(char* line) {
  // Strip parenthesis and semicolon comments.
  bool inComment = false;
  size_t out = 0;
  for (size_t i = 0; line[i]; ++i) {
    if (line[i] == ';') break;
    if (line[i] == '(') { inComment = true; continue; }
    if (line[i] == ')') { inComment = false; continue; }
    if (!inComment) line[out++] = line[i];
  }
  line[out] = '\0';
  while (*line == ' ' || *line == '\t') ++line;
  if (*line == '\0' || *line == '%') { reply("ok"); return; }

  float codeValue;
  const bool hasG = numberAfter(line, 'G', codeValue);
  if (strcmp(line, "M114") == 0) { replyPosition(false); return; }
  if (strcmp(line, "TUNE?") == 0) { replyTuning(false); return; }
  if (strncmp(line, "TUNE ", 5) == 0) {
    char* axisToken = strtok(line + 5, " \t");
    char* stepsToken = strtok(nullptr, " \t");
    if (!axisToken || !stepsToken || axisToken[1] != '\0') { reply("error:use TUNE X steps_per_inch"); return; }
    const char axis = toupper(static_cast<unsigned char>(axisToken[0]));
    const float stepsPerInch = static_cast<float>(atof(stepsToken));
    if (!setAxisStepsPerMm(axis, stepsPerInch / 25.4f)) { reply("error:invalid tuning value"); return; }
    replyTuning(true); return;
  }
  float x = getEstimatedXY().x, y = getEstimatedXY().y, z = getEstimatedZ();
  float value;
  if (numberAfter(line, 'F', value)) feedRate = value;

  if (hasG && lroundf(codeValue) == 20) { unitScale = 25.4f; reply("ok"); return; }
  if (hasG && lroundf(codeValue) == 21) { unitScale = 1.0f; reply("ok"); return; }
  if (hasG && lroundf(codeValue) == 90) { absoluteMode = true; reply("ok"); return; }
  if (hasG && lroundf(codeValue) == 91) { absoluteMode = false; reply("ok"); return; }
  if (hasG && lroundf(codeValue) == 92) {
    if (numberAfter(line, 'X', value)) x = value * unitScale;
    if (numberAfter(line, 'Y', value)) y = value * unitScale;
    if (numberAfter(line, 'Z', value)) z = value * unitScale;
    setCurrentPositionXYZ(x, y, z);
    replyPosition(true); return;
  }
  if (hasG && (lroundf(codeValue) == 0 || lroundf(codeValue) == 1)) motionMode = lroundf(codeValue);
  const bool hasAxis = numberAfter(line, 'X', value) || numberAfter(line, 'Y', value) || numberAfter(line, 'Z', value);
  if ((hasG && (lroundf(codeValue) == 0 || lroundf(codeValue) == 1)) || (!hasG && hasAxis && motionMode >= 0)) {
    if (!hasG && !hasAxis) { reply("ok"); return; }
    if (numberAfter(line, 'X', value)) x = absoluteMode ? value * unitScale : x + value * unitScale;
    if (numberAfter(line, 'Y', value)) y = absoluteMode ? value * unitScale : y + value * unitScale;
    if (numberAfter(line, 'Z', value)) z = absoluteMode ? value * unitScale : z + value * unitScale;
    if (!moveToXYZ(x, y, z)) { reply("error:out of range"); return; }
    replyPosition(true); return;
  }
  if (hasG) { reply("error:unsupported G code"); return; }

  if (strncmp(line, "PING", 4) == 0) { reply("READY"); return; }
  if (strncmp(line, "ZEROX", 5) == 0) { setAxisZero('X'); replyPosition(true); return; }
  if (strncmp(line, "ZEROY", 5) == 0) { setAxisZero('Y'); replyPosition(true); return; }
  if (strncmp(line, "ZEROZ", 5) == 0) { setAxisZero('Z'); replyPosition(true); return; }
  if (strncmp(line, "HOMEZERO", 8) == 0 || strncmp(line, "ZERO", 4) == 0) { setHomeToCurrentPosition(); replyPosition(true); return; }
  if (strcmp(line, "PENUP") == 0 || strcmp(line, "M5") == 0) { penUp(); reply("ok"); return; }
  if (strcmp(line, "PENDOWN") == 0 || strcmp(line, "M3") == 0) { penDown(); reply("ok"); return; }
  if (strncmp(line, "MOVE ", 5) == 0) {
    char* xToken = strtok(line + 5, " \t");
    char* yToken = strtok(nullptr, " \t");
    if (!xToken || !yToken) { reply("error:bad MOVE"); return; }
    float mx = static_cast<float>(atof(xToken));
    float my = static_cast<float>(atof(yToken));
    if (!moveToXYZ(mx, my, getEstimatedZ())) reply("error:out of range"); else reply("ok");
    return;
  }
  reply("error:unknown command");
}
}

void initializeDrawer() {
  serialLength = 0;
  penUp();
  disableMotors();
  reply("CNC_READY");
}

void processDrawerSerial() {
  while (Serial.available() > 0) {
    const char incoming = static_cast<char>(Serial.read());
    if (incoming == '\r') continue;
    if (incoming == '\n') {
      serialBuffer[serialLength] = '\0';
      if (serialLength > 0) handleGcode(serialBuffer);
      serialLength = 0;
      continue;
    }
    if (serialLength < SERIAL_BUFFER_SIZE - 1) serialBuffer[serialLength++] = incoming;
    else { serialLength = 0; reply("error:line too long"); }
  }
}
