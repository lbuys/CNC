#include "config.h"

#include <math.h>
#include <stdlib.h>
#include <EEPROM.h>

const uint8_t X_STEP_PIN = 2;
const uint8_t X_DIR_PIN = 5;
const uint8_t Y_STEP_PIN = 3;
const uint8_t Y_DIR_PIN = 6;
const uint8_t Z_STEP_PIN = 4;
const uint8_t Z_DIR_PIN = 7;
const uint8_t STEPPER_ENABLE_PIN = 8;
const uint8_t PEN_SERVO_PIN = A3;
const uint8_t PEN_UP_ANGLE = 70;
const uint8_t PEN_DOWN_ANGLE = 110;
const float X_STEPS_PER_MM = 80.0f;
const float Y_STEPS_PER_MM = 80.0f;
const float Z_STEPS_PER_MM = 400.0f;
const float MAX_X_MM = 300.0f;
const float MAX_Y_MM = 300.0f;
const float MAX_Z_MM = 100.0f;
const bool X_DIR_INVERTED = false;
const bool Y_DIR_INVERTED = false;
const bool Z_DIR_INVERTED = false;

Servo penServo;

namespace {
constexpr unsigned int STEP_HIGH_US = 250;
constexpr unsigned int STEP_LOW_US = 250;

long currentXSteps = 0;
long currentYSteps = 0;
long currentZSteps = 0;
float xStepsPerMm = X_STEPS_PER_MM;
float yStepsPerMm = Y_STEPS_PER_MM;
float zStepsPerMm = Z_STEPS_PER_MM;

struct StoredTuning {
  uint16_t magic;
  float x;
  float y;
  float z;
};
constexpr uint16_t TUNING_MAGIC = 0xC35A;

void saveTuning() {
  StoredTuning stored = {TUNING_MAGIC, xStepsPerMm, yStepsPerMm, zStepsPerMm};
  EEPROM.put(0, stored);
}

bool validTuningValue(float value) {
  return isfinite(value) && value >= 0.1f && value <= 10000.0f;
}

float clampToRange(float value, float minValue, float maxValue) {
  if (value < minValue) {
    return minValue;
  }

  if (value > maxValue) {
    return maxValue;
  }

  return value;
}

void pulseStepPin(uint8_t pin) {
  digitalWrite(pin, HIGH);
  delayMicroseconds(STEP_HIGH_US);
  digitalWrite(pin, LOW);
  delayMicroseconds(STEP_LOW_US);
}

void setAxisDirection(uint8_t pin, long deltaSteps, bool inverted) {
  const bool forward = deltaSteps >= 0;
  digitalWrite(pin, forward ^ inverted ? HIGH : LOW);
}

long mmToSteps(float mm, float stepsPerMm) {
  return lroundf(mm * stepsPerMm);
}

float stepsToMm(long steps, float stepsPerMm) {
  if (stepsPerMm == 0.0f) {
    return 0.0f;
  }

  return static_cast<float>(steps) / stepsPerMm;
}
}

void configureMachine() {
  StoredTuning stored;
  EEPROM.get(0, stored);
  if (stored.magic == TUNING_MAGIC && validTuningValue(stored.x) &&
      validTuningValue(stored.y) && validTuningValue(stored.z)) {
    xStepsPerMm = stored.x;
    yStepsPerMm = stored.y;
    zStepsPerMm = stored.z;
  }
  pinMode(X_STEP_PIN, OUTPUT);
  pinMode(X_DIR_PIN, OUTPUT);
  pinMode(Y_STEP_PIN, OUTPUT);
  pinMode(Y_DIR_PIN, OUTPUT);
  pinMode(Z_STEP_PIN, OUTPUT);
  pinMode(Z_DIR_PIN, OUTPUT);
  pinMode(STEPPER_ENABLE_PIN, OUTPUT);

  digitalWrite(X_STEP_PIN, LOW);
  digitalWrite(Y_STEP_PIN, LOW);
  digitalWrite(Z_STEP_PIN, LOW);
  disableMotors();

  penServo.attach(PEN_SERVO_PIN);
  penUp();
}

bool moveToXY(float x, float y) {
  return moveToXYZ(x, y, getEstimatedZ());
}

bool moveToXYZ(float x, float y, float z) {
  if (x < 0.0f || x > MAX_X_MM || y < 0.0f || y > MAX_Y_MM || z < -MAX_Z_MM || z > MAX_Z_MM) {
    return false;
  }

  const float clampedX = clampToRange(x, 0.0f, MAX_X_MM);
  const float clampedY = clampToRange(y, 0.0f, MAX_Y_MM);
  const long targetXSteps = mmToSteps(clampedX, xStepsPerMm);
  const long targetYSteps = mmToSteps(clampedY, yStepsPerMm);
  const long targetZSteps = mmToSteps(clampToRange(z, -MAX_Z_MM, MAX_Z_MM), zStepsPerMm);
  long deltaX = targetXSteps - currentXSteps;
  long deltaY = targetYSteps - currentYSteps;
  long deltaZ = targetZSteps - currentZSteps;

  enableMotors();
  setAxisDirection(X_DIR_PIN, deltaX, X_DIR_INVERTED);
  setAxisDirection(Y_DIR_PIN, deltaY, Y_DIR_INVERTED);
  setAxisDirection(Z_DIR_PIN, deltaZ, Z_DIR_INVERTED);

  long remainingX = labs(deltaX);
  long remainingY = labs(deltaY);
  long remainingZ = labs(deltaZ);
  const long stepCount = max(remainingX, max(remainingY, remainingZ));
  long errorX = 0;
  long errorY = 0;
  long errorZ = 0;

  for (long step = 0; step < stepCount; ++step) {
    errorX += remainingX;
    errorY += remainingY;
    errorZ += remainingZ;

    if (errorX >= stepCount && remainingX > 0) {
      pulseStepPin(X_STEP_PIN);
      currentXSteps += deltaX >= 0 ? 1 : -1;
      errorX -= stepCount;
    }

    if (errorY >= stepCount && remainingY > 0) {
      pulseStepPin(Y_STEP_PIN);
      currentYSteps += deltaY >= 0 ? 1 : -1;
      errorY -= stepCount;
    }

    if (errorZ >= stepCount && remainingZ > 0) {
      pulseStepPin(Z_STEP_PIN);
      currentZSteps += deltaZ >= 0 ? 1 : -1;
      errorZ -= stepCount;
    }
  }

  currentXSteps = targetXSteps;
  currentYSteps = targetYSteps;
  currentZSteps = targetZSteps;
  return true;
}

float getEstimatedZ() { return stepsToMm(currentZSteps, zStepsPerMm); }

Point2D getEstimatedXY() {
  return {stepsToMm(currentXSteps, xStepsPerMm),
          stepsToMm(currentYSteps, yStepsPerMm), true};
}

void penUp() {
  penServo.write(PEN_UP_ANGLE);
}

void penDown() {
  penServo.write(PEN_DOWN_ANGLE);
}

void setCurrentPosition(float x, float y) {
  currentXSteps = mmToSteps(clampToRange(x, 0.0f, MAX_X_MM), X_STEPS_PER_MM);
  currentYSteps = mmToSteps(clampToRange(y, 0.0f, MAX_Y_MM), Y_STEPS_PER_MM);
}

void setCurrentPositionXYZ(float x, float y, float z) {
  currentXSteps = mmToSteps(clampToRange(x, 0.0f, MAX_X_MM), X_STEPS_PER_MM);
  currentYSteps = mmToSteps(clampToRange(y, 0.0f, MAX_Y_MM), Y_STEPS_PER_MM);
  currentZSteps = mmToSteps(clampToRange(z, -MAX_Z_MM, MAX_Z_MM), Z_STEPS_PER_MM);
}

void setHomeToCurrentPosition() {
  currentXSteps = 0;
  currentYSteps = 0;
  currentZSteps = 0;
}

void setAxisZero(char axis) {
  if (axis == 'X') currentXSteps = 0;
  else if (axis == 'Y') currentYSteps = 0;
  else if (axis == 'Z') currentZSteps = 0;
}

float getAxisStepsPerMm(char axis) {
  if (axis == 'X') return xStepsPerMm;
  if (axis == 'Y') return yStepsPerMm;
  if (axis == 'Z') return zStepsPerMm;
  return 0.0f;
}

bool setAxisStepsPerMm(char axis, float stepsPerMm) {
  if (!validTuningValue(stepsPerMm)) return false;
  if (axis == 'X') {
    const float position = getEstimatedXY().x;
    xStepsPerMm = stepsPerMm;
    currentXSteps = mmToSteps(position, xStepsPerMm);
  } else if (axis == 'Y') {
    const float position = getEstimatedXY().y;
    yStepsPerMm = stepsPerMm;
    currentYSteps = mmToSteps(position, yStepsPerMm);
  } else if (axis == 'Z') {
    const float position = getEstimatedZ();
    zStepsPerMm = stepsPerMm;
    currentZSteps = mmToSteps(position, zStepsPerMm);
  } else {
    return false;
  }
  saveTuning();
  return true;
}

void enableMotors() {
  digitalWrite(STEPPER_ENABLE_PIN, LOW);
}

void disableMotors() {
  digitalWrite(STEPPER_ENABLE_PIN, HIGH);
}
