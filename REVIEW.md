# Review

Use the review guidance from the base branch. Compare the diff with the requested outcome. Trace affected callers and failure paths. Check that tests would catch
a regression. Give the location, consequence and reproduction for each blocking issue. Separate optional suggestions.
Recheck fixes before approving.

- Inspect public text and logs for sensitive data. Check identity, permissions and bypass paths on workflow changes.
  A failed, cancelled or unexpectedly skipped required check must block the merge.
- When screens exist, use the private preview and compare each changed view with its approved mockup.
  Missing, added or reshaped elements and differences over 8 px need correction or approval. Minor spacing and a
  one-line change in wrapping with all text visible are nits. Measure contrast, spacing and overlap.
- Check touch, gamepad, keyboard with visible focus, mouse and trackpad. Verify English and Spanish.
  For playable content target 60 fps and keep at least 30 fps.
- Verify each new editor operation in the game scene that called for it. Confirm the same result through code and
  a JSON save and reload using Framework formats. Check that feedback leaves the creator in control.
