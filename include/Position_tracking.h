#pragma once

#include <Arduino.h>

struct Point2D {
  float x;
  float y;
  bool valid;
};

struct BeltLengths {
  float leftMm;
  float rightMm;
  bool valid;
};

struct ServoAngles {
  float leftDeg;
  float rightDeg;
  bool valid;
};

struct ServoPlotterGeometry {
  float leftAnchorX;
  float leftAnchorY;
  float rightAnchorX;
  float rightAnchorY;
  float leftZeroAngleDeg;
  float rightZeroAngleDeg;
  float leftZeroLengthMm;
  float rightZeroLengthMm;
  float leftSpoolRadiusMm;
  float rightSpoolRadiusMm;
};

float beltLengthFromServoAngle(float angleDeg, float zeroAngleDeg,
                               float zeroLengthMm, float spoolRadiusMm);

Point2D calculatePointFromBeltLengths(float leftLengthMm, float rightLengthMm,
                                      float leftAnchorX, float leftAnchorY,
                                      float rightAnchorX, float rightAnchorY);

Point2D calculatePointFromServoAngles(float leftAngleDeg, float rightAngleDeg,
                                      const ServoPlotterGeometry& geometry);

BeltLengths calculateBeltLengthsFromPoint(float x, float y,
                                          const ServoPlotterGeometry& geometry);

float servoAngleFromBeltLength(float beltLengthMm, float zeroAngleDeg,
                               float zeroLengthMm, float spoolRadiusMm);

ServoAngles calculateServoAnglesFromPoint(float x, float y,
                                          const ServoPlotterGeometry& geometry);
