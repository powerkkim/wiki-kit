package com.sample.customer;

public interface CustomerService {
    List<Customer> search(CustomerCond cond);
    void remove(String custId);
}
