#include "config.h"

#include <math.h>
#include <stdlib.h>

const uint8_t X_STEP_PIN = 2;
const uint8_t X_DIR_PIN = 5;
const uint8_t Y_STEP_PIN = 3;
const uint8_t Y_DIR_PIN = 6;
const uint8_t STEPPER_ENABLE_PIN = 8;
const uint8_t PEN_SERVO_PIN = A3;
const uint8_t PEN_UP_ANGLE = 70;
const uint8_t PEN_DOWN_ANGLE = 110;
const float X_STEPS_PER_MM = 80.0f;
const float Y_STEPS_PER_MM = 80.0f;
const float MAX_X_MM = 100.0f;
const float MAX_Y_MM = 100.0f;
const bool X_DIR_INVERTED = false;
const bool Y_DIR_INVERTED = false;

Servo penServo;

namespace {
constexpr unsigned int STEP_HIGH_US = 250;
constexpr unsigned int STEP_LOW_US = 250;

long currentXSteps = 0;
long currentYSteps = 0;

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
  pinMode(X_STEP_PIN, OUTPUT);
  pinMode(X_DIR_PIN, OUTPUT);
  pinMode(Y_STEP_PIN, OUTPUT);
  pinMode(Y_DIR_PIN, OUTPUT);
  pinMode(STEPPER_ENABLE_PIN, OUTPUT);

  digitalWrite(X_STEP_PIN, LOW);
  digitalWrite(Y_STEP_PIN, LOW);
  disableMotors();

  penServo.attach(PEN_SERVO_PIN);
  penUp();
}

bool moveToXY(float x, float y) {
  if (x < 0.0f || x > MAX_X_MM || y < 0.0f || y > MAX_Y_MM) {
    return false;
  }

  const float clampedX = clampToRange(x, 0.0f, MAX_X_MM);
  const float clampedY = clampToRange(y, 0.0f, MAX_Y_MM);
  const long targetXSteps = mmToSteps(clampedX, X_STEPS_PER_MM);
  const long targetYSteps = mmToSteps(clampedY, Y_STEPS_PER_MM);
  long deltaX = targetXSteps - currentXSteps;
  long deltaY = targetYSteps - currentYSteps;

  enableMotors();
  setAxisDirection(X_DIR_PIN, deltaX, X_DIR_INVERTED);
  setAxisDirection(Y_DIR_PIN, deltaY, Y_DIR_INVERTED);

  long remainingX = labs(deltaX);
  long remainingY = labs(deltaY);
  const long stepCount = remainingX > remainingY ? remainingX : remainingY;
  long errorX = 0;
  long errorY = 0;

  for (long step = 0; step < stepCount; ++step) {
    errorX += remainingX;
    errorY += remainingY;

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
  }

  currentXSteps = targetXSteps;
  currentYSteps = targetYSteps;
  return true;
}

Point2D getEstimatedXY() {
  return {stepsToMm(currentXSteps, X_STEPS_PER_MM),
          stepsToMm(currentYSteps, Y_STEPS_PER_MM), true};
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

void setHomeToCurrentPosition() {
  currentXSteps = 0;
  currentYSteps = 0;
}

void enableMotors() {
  digitalWrite(STEPPER_ENABLE_PIN, LOW);
}

void disableMotors() {
  digitalWrite(STEPPER_ENABLE_PIN, HIGH);
}
