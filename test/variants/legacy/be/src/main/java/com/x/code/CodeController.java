package com.x.code;
@RestController
@RequestMapping("/api/code")
public class CodeController {
  private final CodeService codeService;
  @GetMapping("/{grpCd}")
  public List<Map> list(@PathVariable String grpCd) { return codeService.list(grpCd); }
}
