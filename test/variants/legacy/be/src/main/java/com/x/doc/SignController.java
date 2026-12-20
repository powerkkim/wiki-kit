package com.x.doc;
@RestController
@RequestMapping("/api/sign")
public class SignController {
  private final DocService docService;
  @PostMapping("/{id}/approve")
  public void approve(@PathVariable String id) { docService.approve(id); }
  @PostMapping("/{id}/reject")
  public void reject(@PathVariable String id) { docService.reject(id); }
}
