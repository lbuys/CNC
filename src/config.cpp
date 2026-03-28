#include "config.h"

const uint8_t SERVO_X_PIN = 9;
const uint8_t SERVO_Y_PIN = 10;

const ServoPlotterGeometry PLOTTER_GEOMETRY = {
    0.0f,    0.0f,   // Left servo anchor X/Y in mm
    300.0f,  0.0f,   // Right servo anchor X/Y in mm
    90.0f,   90.0f,  // Servo angle where the zero lengths were measured
    212.0f,  212.0f, // Belt length at the zero angle in mm
    10.0f,   10.0f   // Spool radius in mm
};

Servo xServo;
Servo yServo;

namespace {
float clampServoAngle(float angleDeg) {
  if (angleDeg < 0.0f) {
    return 0.0f;
  }

  if (angleDeg > 180.0f) {
    return 180.0f;
  }

  return angleDeg;
}
}

void configureServos() {
  xServo.attach(SERVO_X_PIN);
  yServo.attach(SERVO_Y_PIN);
}

bool moveToXY(float x, float y) {
  const ServoAngles targetAngles =
      calculateServoAnglesFromPoint(x, y, PLOTTER_GEOMETRY);

  if (!targetAngles.valid) {
    return false;
  }

  xServo.write(clampServoAngle(targetAngles.leftDeg));
  yServo.write(clampServoAngle(targetAngles.rightDeg));
  return true;
}

Point2D getEstimatedXY() {
  return calculatePointFromServoAngles(static_cast<float>(xServo.read()),
                                       static_cast<float>(yServo.read()),
                                       PLOTTER_GEOMETRY);
}
